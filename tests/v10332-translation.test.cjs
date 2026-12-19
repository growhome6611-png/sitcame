'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const {settings, translate, providerCall} = require('../internal_translation.cjs');
const {makeHandler} = require('../api/internal.js');

const key = 'synthetic_google_key_for_testing_123';
const drawingPath = 'projects/p/drawings/d';
const at = '2026-12-19T03:00:00Z';
const source = 'Vệ sinh mép đèn';
const zh = '清洁灯具边缘';
process.env.SITECAM_CODE_VAULT_KEY = 'a0'.repeat(32);

function setup() {
 const data = new Map([[drawingPath, {active: true}]]), sent = [];
 const pinPath = id => drawingPath + '/pins/' + id;
 function ref(path) {
  return {path, id: path.split('/').at(-1), collection: name => collection(path + '/' + name),
   get: async () => snapshot(path), set: async (value, options) => write(path, value, options)};
 }
 function snapshot(path) {
  return {ref: ref(path), exists: data.has(path), data: () => structuredClone(data.get(path))};
 }
 function collection(path, cap = Infinity, cursor = '') {
  return {doc: id => ref(path + '/' + id), orderBy: () => collection(path, cap, cursor),
   limit: size => collection(path, size, cursor), startAfter: doc => collection(path, cap, doc.id),
   get: async () => ({docs: [...data.keys()].sort().filter(key => key.startsWith(path + '/') &&
    !key.slice(path.length + 1).includes('/') && key.slice(path.length + 1) > cursor).slice(0, cap).map(snapshot)})};
 }
 function write(path, value, options) {
  data.set(path, structuredClone({...options?.merge && data.get(path), ...value}));
 }
 const txn = async fn => {
  const writes = [];
  const result = await fn({
   get: doc => {assert.equal(writes.length, 0);return doc.get();},
   set: (doc, value) => writes.push(() => write(doc.path, value)),
   delete: doc => writes.push(() => data.delete(doc.path)),
   update: (doc, value) => writes.push(() => {
    const pin = data.get(doc.path);
    for (const [field, translation] of Object.entries(value)) {
     const [name, target] = field.split('.');
     pin[name] = {...pin[name], [target]: translation};
    }
   })
  });
  for (const write of writes) write();
  return result;
 };
 const db = {collection, runTransaction: txn}, dr = ref(drawingPath);
 const saveKey = (provider = 'google') => settings({db, b: {op: 'translationSaveKey', provider, key}, actor: 'admin', at});
 const fetcher = async (url, options) => {
  sent.push({url, options});
  const body = JSON.parse(options.body);
  return Response.json({data: {translations: body.q.map(() => ({translatedText: zh}))}});
 };
 return {data, sent, db, dr, saveKey, fetcher, pinPath,
  pin: (id, patch = {}) => data.set(pinPath(id), {id, description: source, version: 5, ...patch}),
  batch: (b, providerFetch = fetcher) => translate({b: {provider: 'google', target: 'zh-CN', ...b}, db, dr, txn, at, fetcher: providerFetch})};
}

test('provider keys are write-only, encrypted, independently configurable and removable', async () => {
 const f = setup();
 assert.deepEqual(await f.saveKey(), {configured: {google: true, gemini: false}});
 await f.saveKey('gemini');
 assert.ok(!JSON.stringify([...f.data]).includes(key));
 assert.deepEqual(await settings({db: f.db, b: {op: 'translationSaveKey', provider: 'google', remove: true}, at, actor: 'admin'}),
  {configured: {google: false, gemini: true}});
});

test('whole drawing paginates, excludes deleted and empty pins, leaves version and other target intact', async () => {
 const f = setup();await f.saveKey();
 for (let index = 0; index < 11; index++) f.pin('pin' + String(index).padStart(2, '0'));
 f.pin('pin00', {translations: {vi: {source, text: 'Đã kiểm tra'}}});
 f.pin('pin09', {deleted: true});f.pin('pin10', {description: ''});
 const first = await f.batch({});
 const second = await f.batch({cursor: first.nextCursor});
 assert.equal(first.nextCursor, 'pin07');assert.equal(second.nextCursor, null);
 assert.equal([...first.items, ...second.items].filter(row => row.status === 'translated').length, 9);
 const pin = f.data.get(f.pinPath('pin00'));
 assert.equal(pin.version, 5);assert.equal(pin.description, source);assert.equal(pin.translations.vi.text, 'Đã kiểm tra');
 assert.equal(pin.translations['zh-CN'].text, zh);
 assert.deepEqual(JSON.parse(f.sent[0].options.body).q, [source]);
 assert.equal(f.sent[0].options.headers['x-goog-api-key'], key);
 assert.ok(!f.sent[0].url.includes(key));
 assert.equal((await f.batch({pinIds: ['pin00'], provider: 'gemini'})).items[0].status, 'saved');
 assert.equal(f.sent.length, 2);
});

test('concurrent request skips a held pin, note edit invalidates old work, failure releases the lease', async () => {
 const f = setup();await f.saveKey();f.pin('p1');
 let started, release;
 const called = new Promise(resolve => {started = resolve;});
 const pending = f.batch({pinIds: ['p1']}, async (...args) => {
  await new Promise(resolve => {release = resolve;started();});
  return f.fetcher(...args);
 });
 await called;
 assert.equal((await f.batch({pinIds: ['p1']})).items[0].status, 'busy');
 f.pin('p1', {description: 'Sơn lại', version: 6});release();
 assert.equal((await pending).items[0].status, 'changed');
 assert.equal(f.data.get(f.pinPath('p1')).translations, undefined);
 await assert.rejects(f.batch({pinIds: ['p1']}, async () => new Response(null, {status: 429})), /translation_quota/);
 assert.equal((await f.batch({pinIds: ['p1']})).items[0].status, 'translated');
 f.data.set(drawingPath, {active: true, archived: true});
 await assert.rejects(f.batch({pinIds: ['p1']}), /not_found/);
});

test('Gemini structured results remain ordered and invalid shapes fail closed', async () => {
 assert.deepEqual(await providerCall('gemini', key, 'vi', ['一', '二'], async (url, options) => {
  assert.match(url, /gemini-3\.1-flash-lite:generateContent$/);
  assert.deepEqual(JSON.parse(JSON.parse(options.body).contents[0].parts[0].text), ['一', '二']);
  return Response.json({candidates: [{content: {parts: [{text: '["Một","Hai"]'}]}}]});
 }), ['Một', 'Hai']);
 await assert.rejects(providerCall('google', key, 'vi', ['一'], async () => Response.json({data: {translations: []}})), /translation_invalid_result/);
});

test('translation API denies non-admin requests before reading provider secrets or pins', async () => {
 const f = setup();
 const config = {admin: 'owner@example.test', origin: 'https://sitecam.test'};
 const auth = {verifyIdToken: async () => ({uid: 'member', firebase: {sign_in_provider: 'anonymous'}})};
 const handler = makeHandler(() => config, () => ({auth, db: f.db}));
 for (const op of ['translationStatus', 'translationSaveKey', 'translationBatch']) {
  const req = {method: 'POST', query: {}, headers: {authorization: 'Bearer translation-test-fixture-token', origin: config.origin}, body: {op}};
  let status, value;
  await handler(req, {setHeader() {}, status(code){status = code;return {json(body){value = body;}};}});
  assert.equal(status, 403);assert.equal(value.error, 'admin_required');
 }
});
