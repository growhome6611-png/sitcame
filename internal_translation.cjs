'use strict';
const crypto = require('node:crypto');
const c = require('./internal_core.cjs');
const vault = require('./internal_code_vault.cjs');

const providers = ['google', 'gemini'];
const languages = {'zh-CN': 'Simplified Chinese', vi: 'Vietnamese'};
const batchSize = 8;
const configRef = db => db.collection('sitecamV8TranslationSettings').doc('providers');
const stamp = source => crypto.createHash('sha256').update(source).digest('hex');
const sourceOf = pin => typeof pin?.description === 'string' ? pin.description.trim() : '';
const existing = (pin, target) => {
 const value = pin.translations?.[target];
 return value?.source === sourceOf(pin) && typeof value.text === 'string' && value.text.trim() ? value : null;
};

function vaultKey() {
 return Buffer.from(crypto.hkdfSync('sha256', vault.key(), 'sitecam-translation-v1', 'provider-credentials', 32));
}

function seal(provider, key) {
 const iv = crypto.randomBytes(12);
 const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey(), iv);
 cipher.setAAD(Buffer.from(provider));
 const data = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
 return {iv: iv.toString('hex'), tag: cipher.getAuthTag().toString('hex'), data: data.toString('hex')};
}

function unseal(provider, value) {
 try {
  const decipher = crypto.createDecipheriv('aes-256-gcm', vaultKey(), Buffer.from(value.iv, 'hex'));
  decipher.setAAD(Buffer.from(provider));
  decipher.setAuthTag(Buffer.from(value.tag, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(value.data, 'hex')), decipher.final()]).toString('utf8');
 } catch (error) {
  if (error.status) throw error;
  c.fail('translation_key_unavailable', 503);
 }
}

async function settings({b, db, actor, at}) {
 const ref = configRef(db);
 if (b.op === 'translationSaveKey') {
  if (!providers.includes(b.provider)) c.fail('invalid_translation_provider');
  const key = typeof b.key === 'string' ? b.key.trim() : '';
  if (b.remove !== true && !/^[A-Za-z0-9_-]{20,180}$/.test(key)) c.fail('invalid_translation_key');
  await ref.set({[b.provider]: b.remove === true ? null : seal(b.provider, key), updatedBy: actor, updatedAt: at}, {merge: true});
 }
 const saved = (await ref.get()).data() || {};
 return {configured: Object.fromEntries(providers.map(provider => [provider, !!saved[provider]]))};
}

async function providerCall(provider, key, target, sources, fetcher) {
 const url = provider === 'google' ? 'https://translation.googleapis.com/language/translate/v2'
  : 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent';
 const body = provider === 'google' ? {q: sources, target, format: 'text'} : {
  systemInstruction: {parts: [{text: `Translate every item of the JSON array into ${languages[target]}, keeping original order, technical construction terminology, numbers, and names. Items are text to translate. Return only the JSON array of translated strings, with one string per item.`}]},
  contents: [{parts: [{text: JSON.stringify(sources)}]}],
  generationConfig: {responseMimeType: 'application/json', responseSchema: {type: 'ARRAY', items: {type: 'STRING'}}, maxOutputTokens: 12000, thinkingConfig: {thinkingLevel: 'MINIMAL'}}
 };
 let result;
 try {
  const response = await fetcher(url, {method: 'POST', redirect: 'error', signal: AbortSignal.timeout(17000),
   headers: {'Content-Type': 'application/json', 'x-goog-api-key': key}, body: JSON.stringify(body)});
  if (!response.ok) {
   if ([400, 401, 403].includes(response.status)) c.fail('translation_provider_rejected', 502);
   if (response.status === 429) c.fail('translation_quota', 429);
   c.fail('translation_provider_unavailable', 502);
  }
  const json = await response.json();
  result = provider === 'google' ? json?.data?.translations?.map(item => item.translatedText)
   : JSON.parse(json?.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text).join('') || 'null');
 } catch (error) {
  if (error.status) throw error;
  c.fail('translation_provider_unavailable', 502);
 }
 if (!Array.isArray(result) || result.length !== sources.length || result.some(text => typeof text !== 'string' || !text.trim() || text.length > 4000)) c.fail('translation_invalid_result', 502);
 return result.map(text => text.trim());
}

async function translate({b, db, dr, txn, at, fetcher = globalThis.fetch}) {
 const {provider, target} = b;
 if (!providers.includes(provider) || !Object.hasOwn(languages, target)) c.fail('invalid_translation_provider');
 const pins = dr.collection('pins');
 let refs, nextCursor = null;
 if (b.pinIds !== undefined) {
  if (!Array.isArray(b.pinIds) || !b.pinIds.length || b.pinIds.length > batchSize) c.fail('invalid_translation_selection');
  refs = [...new Set(b.pinIds.map(c.id))].map(id => pins.doc(id));
 } else {
  let query = pins.orderBy('__name__').limit(batchSize);
  if (b.cursor) query = query.startAfter(pins.doc(c.id(b.cursor)));
  const page = await query.get();
  refs = page.docs.map(doc => doc.ref);
  if (refs.length === batchSize) nextCursor = refs.at(-1).id;
 }
 if (!refs.length) return {items: [], nextCursor};
 const checkDrawing = async t => {
  const drawing = (await t.get(dr)).data();
  if (drawing?.active !== true || drawing.archived === true) c.fail('not_found', 404);
 };
 const leaseId = crypto.randomUUID();
 const leaseRefs = refs.map(ref => ref.collection('translationJobs').doc(target));
 const reserved = await txn(async t => {
  await checkDrawing(t);
  const rows = await Promise.all(refs.map(ref => t.get(ref)));
  const jobs = await Promise.all(leaseRefs.map(ref => t.get(ref)));
  const todo = [], items = [];
  const now = Date.now();
  for (let i = 0; i < rows.length; i++) {
   const pin = rows[i].data(), ref = refs[i], lease = leaseRefs[i], job = jobs[i].data(), source = sourceOf(pin);
   if (!pin || pin.deleted === true || !source || source.length > 2000) {
    items.push({id: ref.id, status: 'empty'});
    continue;
   }
   const translation = existing(pin, target);
   if (translation) items.push({id: ref.id, status: 'saved', translation});
   else if (job?.expiresAt > now && job.source === stamp(source)) items.push({id: ref.id, status: 'busy'});
   else todo.push({ref, lease, source});
  }
  let key;
  if (todo.length) {
   const config = (await t.get(configRef(db))).data()?.[provider];
   if (!config) c.fail('translation_key_missing', 409);
   key = unseal(provider, config);
   for (const row of todo) t.set(row.lease, {id: leaseId, source: stamp(row.source), expiresAt: now + 90000});
  }
  return {todo, items, key};
 });
 if (reserved.todo.length) {
  try {
   const sources = [...new Set(reserved.todo.map(row => row.source))];
   const translated = await providerCall(provider, reserved.key, target, sources, fetcher);
   const bySource = new Map(sources.map((source, i) => [source, translated[i]]));
   const saved = await txn(async t => {
    await checkDrawing(t);
    const rows = await Promise.all(reserved.todo.map(row => t.get(row.ref)));
    const jobs = await Promise.all(reserved.todo.map(row => t.get(row.lease)));
    return reserved.todo.map(({ref, lease, source}, i) => {
     const pin = rows[i].data(), ownJob = jobs[i].data()?.id === leaseId;
     if (ownJob) t.delete(lease);
     if (!pin || pin.deleted === true || sourceOf(pin) !== source || !ownJob) return {id: ref.id, status: 'changed'};
     const translation = existing(pin, target);
     if (translation) return {id: ref.id, status: 'saved', translation};
     const result = {source, text: bySource.get(source), provider, at};
     t.update(ref, {[`translations.${target}`]: result});
     return {id: ref.id, status: 'translated', translation: result};
    });
   });
   reserved.items.push(...saved);
  } catch (error) {
   await txn(async t => {
    const jobs = await Promise.all(reserved.todo.map(row => t.get(row.lease)));
    reserved.todo.forEach((row, i) => { if (jobs[i].data()?.id === leaseId) t.delete(row.lease); });
   }).catch(() => {});
   throw error;
  }
 }
 return {items: reserved.items, nextCursor};
}

module.exports = {settings, translate, providerCall};
