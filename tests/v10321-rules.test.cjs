'use strict';
// Run only against the local emulator. No credentials or live project are used.
const { before, after, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, collection, getDoc, getDocs, query, limit, setDoc, updateDoc, deleteDoc, onSnapshot, setLogLevel } = require('firebase/firestore');

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
if (!emulator || !/^(127\.0\.0\.1|localhost):\d+$/.test(emulator)) {
  throw new Error('Run with the localhost Firestore emulator; FIRESTORE_EMULATOR_HOST is required.');
}
const projectId = 'demo-sitecam-v10321-rules';
const [host, portString] = emulator.split(':');
const uid = 'device_1', personId = 'person_1';
const projects = ['project_1', 'project_2'];
const inviteId = 'invite_1';
const linkKey = project => crypto.createHash('sha256').update(JSON.stringify([project, inviteId])).digest('hex');
const projectPath = project => 'sitecamV8Projects/' + project;
const memberPath = project => projectPath(project) + '/members/' + uid;
const invitePath = project => projectPath(project) + '/personalInvites/' + inviteId;
const linkPath = project => 'sitecamV8PeopleLinks/' + linkKey(project);
const credentialPath = 'sitecamV8MultiCredentials/' + personId;
let env;
setLogLevel('silent');
const context = (id = uid) => env.authenticatedContext(id, { firebase: { sign_in_provider: 'anonymous' } }).firestore();
async function adminWrite(fn) { return env.withSecurityRulesDisabled(ctx => fn(ctx.firestore())); }
const patch = (name, values) => adminWrite(db => updateDoc(doc(db, name), values));
const remove = name => adminWrite(db => deleteDoc(doc(db, name)));
const replace = (name, values) => adminWrite(db => setDoc(doc(db, name), values));
async function contentAccess(project, allowed = true, db = context()) {
  const check = allowed ? assertSucceeds : assertFails;
  await check(getDoc(doc(db, projectPath(project))));
  await check(getDocs(collection(db, projectPath(project) + '/drawings')));
  await check(getDocs(collection(db, projectPath(project) + '/drawings/drawing_1/pins')));
  await check(getDocs(query(collection(db, projectPath(project) + '/notifications'), limit(20))));
}

before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { host, port: Number(portString), rules: readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') } });
});
after(async () => { if (env) await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await adminWrite(async db => {
    const writes = [
      setDoc(doc(db, 'sitecamV8Control/root'), { uid: 'admin_1', email: 'admin@example.test' }),
      setDoc(doc(db, 'sitecamV8People/' + personId), { id: personId, name: 'Test engineer' }),
      setDoc(doc(db, credentialPath), { id: personId, enabled: true, revision: 1, uids: [uid] })
    ];
    for (const project of projects) {
      const role = project === projects[0] ? 'engineer' : 'manager';
      const member = { uid, id: project, active: true, blocked: false, generation: 0, projectRole: role, multiPersonId: personId, multiInviteId: inviteId, multiLinkKey: linkKey(project), multiRevision: 1 };
      writes.push(
        setDoc(doc(db, projectPath(project)), { id: project, name: project, generation: 0, locked: false, archived: false }),
        setDoc(doc(db, memberPath(project)), member),
        setDoc(doc(db, 'sitecamV8Devices/' + uid + '/projects/' + project), member),
        setDoc(doc(db, invitePath(project)), { id: inviteId, enabled: true, generation: 0, permanent: true, expiresAt: 0, role }),
        setDoc(doc(db, linkPath(project)), { personId, projectId: project, inviteId }),
        setDoc(doc(db, projectPath(project) + '/drawings/drawing_1'), { id: 'drawing_1', active: true }),
        setDoc(doc(db, projectPath(project) + '/drawings/drawing_1/pins/pin_1'), { id: 'pin_1', text: 'Test only' }),
        setDoc(doc(db, projectPath(project) + '/notifications/event_1'), { id: 'event_1' })
      );
    }
    await Promise.all(writes);
  });
});

test('shared code allows project content and separate roles in two explicitly linked projects', async () => {
  await contentAccess(projects[0]);
  await contentAccess(projects[1]);
});

test('unlinking one project denies its content while retaining the other project', async () => {
  await remove(linkPath(projects[0]));
  await contentAccess(projects[0], false);
  await contentAccess(projects[1]);
});

for (const [name, change] of [
  ['missing credential', () => remove(credentialPath)],
  ['revoked credential', () => patch(credentialPath, { enabled: false })],
  ['non-boolean credential enable flag', () => patch(credentialPath, { enabled: 1 })],
  ['rotated credential revision', () => patch(credentialPath, { revision: 2 })],
  ['removed device', () => patch(credentialPath, { uids: ['device_2'] })],
  ['over-capacity device list', () => patch(credentialPath, { uids: [uid, 'device_2', 'device_3', 'device_4'] })],
  ['duplicate device list', () => patch(credentialPath, { uids: [uid, uid] })],
  ['non-string device entry', () => patch(credentialPath, { uids: [uid, 4] })],
  ['invalid device identifier', () => patch(credentialPath, { uids: [uid, 'bad device'] })],
  ['zero credential/member revision', async () => { await patch(credentialPath, { revision: 0 }); await patch(memberPath(projects[0]), { multiRevision: 0 }); }],
  ['fractional credential/member revision', async () => { await patch(credentialPath, { revision: 1.5 }); await patch(memberPath(projects[0]), { multiRevision: 1.5 }); }],
  ['unsafe credential/member revision', async () => { await patch(credentialPath, { revision: 9007199254740992 }); await patch(memberPath(projects[0]), { multiRevision: 9007199254740992 }); }],
  ['credential identity mismatch', () => patch(credentialPath, { id: 'person_2' })],
  ['link identity mismatch', () => patch(linkPath(projects[0]), { personId: 'person_2' })],
  ['link project mismatch', () => patch(linkPath(projects[0]), { projectId: projects[1] })],
  ['link invite mismatch', () => patch(linkPath(projects[0]), { inviteId: 'invite_2' })],
  ['disabled invite', () => patch(invitePath(projects[0]), { enabled: false })],
  ['non-boolean invite enable flag', () => patch(invitePath(projects[0]), { enabled: 'true' })],
  ['expired invite', () => patch(invitePath(projects[0]), { permanent: false, expiresAt: 1 })],
  ['truthy non-boolean permanent invite', () => patch(invitePath(projects[0]), { permanent: 'true', expiresAt: 1 })],
  ['non-numeric expiry', () => patch(invitePath(projects[0]), { permanent: false, expiresAt: String(Date.now() + 3600000) })],
  ['NaN expiry', () => patch(invitePath(projects[0]), { permanent: false, expiresAt: NaN })],
  ['infinite expiry', () => patch(invitePath(projects[0]), { permanent: false, expiresAt: Infinity })],
  ['unsupported invite role', () => patch(invitePath(projects[0]), { role: 'admin' })],
  ['stale member role', () => patch(invitePath(projects[0]), { role: 'manager' })],
  ['stale invite generation', () => patch(invitePath(projects[0]), { generation: 1 })],
  ['stale member generation', () => patch(memberPath(projects[0]), { generation: 1 })],
  ['locked project', () => patch(projectPath(projects[0]), { locked: true })],
  ['archived project', () => patch(projectPath(projects[0]), { archived: true })],
  ['blocked member', () => patch(memberPath(projects[0]), { blocked: true })],
  ['inactive member', () => patch(memberPath(projects[0]), { active: false })],
  ['contractor portal member', () => patch(memberPath(projects[0]), { contractorPortal: true })],
  ['member uid mismatch', () => patch(memberPath(projects[0]), { uid: 'device_2' })],
  ['member project mismatch', () => patch(memberPath(projects[0]), { id: projects[1] })],
  ['null shared marker', () => patch(memberPath(projects[0]), { multiPersonId: null })],
  ['empty shared marker', () => patch(memberPath(projects[0]), { multiPersonId: '' })],
  ['invalid shared identifier', () => patch(memberPath(projects[0]), { multiPersonId: '../person_1' })],
  ['missing linked grant', () => remove(linkPath(projects[0]))],
  ['missing invite', () => remove(invitePath(projects[0]))]
]) {
  test(name + ' fails closed on every project content surface', async () => {
    await change();
    await contentAccess(projects[0], false);
  });
}

for (const marker of ['multiPersonId', 'multiInviteId', 'multiLinkKey', 'multiRevision']) {
  test('orphaned ' + marker + ' cannot fall back to a legacy membership', async () => {
    await replace(memberPath(projects[0]), { uid, id: projects[0], active: true, blocked: false, generation: 0, projectRole: 'engineer', [marker]: marker === 'multiRevision' ? 1 : 'orphaned' });
    await contentAccess(projects[0], false);
  });
}

test('permanent invite permits access without expiry and numeric future temporary expiry works', async () => {
  await replace(invitePath(projects[0]), { id: inviteId, enabled: true, generation: 0, permanent: true, role: 'engineer' });
  await contentAccess(projects[0]);
  await patch(invitePath(projects[0]), { permanent: false, expiresAt: Date.now() + 3600000 });
  await contentAccess(projects[0]);
});

test('missing temporary expiry fails closed', async () => {
  await replace(invitePath(projects[0]), { id: inviteId, enabled: true, generation: 0, permanent: false, role: 'engineer' });
  await contentAccess(projects[0], false);
});

test('three distinct registered devices are allowed; unregistered fourth device is denied', async () => {
  await patch(credentialPath, { uids: [uid, 'device_2', 'device_3'] });
  await contentAccess(projects[0]);
  let base;
  await adminWrite(async db => { base = (await getDoc(doc(db, memberPath(projects[0])))).data(); });
  await replace(projectPath(projects[0]) + '/members/device_4', { ...base, uid: 'device_4' });
  await contentAccess(projects[0], false, context('device_4'));
});

test('legacy membership without a shared marker remains independent of shared credential revocation', async () => {
  await replace(memberPath(projects[0]), { uid, id: projects[0], active: true, blocked: false, generation: 0, personalId: 'legacy_invite', projectRole: 'engineer' });
  await patch(credentialPath, { enabled: false });
  await contentAccess(projects[0]);
  await patch(projectPath(projects[0]), { archived: true });
  await contentAccess(projects[0], false);
});

test('disabled company identity cannot fall back to an otherwise valid shared grant', async () => {
  await replace('sitecamV8CompanyDevices/' + uid, { active: false, scope: 'company' });
  await contentAccess(projects[0], false);
});

test('registered admin can read archived projects but cannot write directly', async () => {
  await patch(projectPath(projects[0]), { archived: true });
  const db = env.authenticatedContext('admin_1', { email_verified: true, email: 'admin@example.test', firebase: { sign_in_provider: 'google.com' } }).firestore();
  await contentAccess(projects[0], true, db);
  await assertFails(updateDoc(doc(db, projectPath(projects[0])), { archived: false }));
});

test('own project mirror metadata stays discoverable after revoke; other device metadata stays private', async () => {
  await patch(credentialPath, { enabled: false });
  const db = context();
  const mirrors = await assertSucceeds(getDocs(collection(db, 'sitecamV8Devices/' + uid + '/projects')));
  assert.equal(mirrors.size, 2);
  await assertFails(getDocs(collection(db, 'sitecamV8Devices/device_2/projects')));
  await contentAccess(projects[0], false, db);
});

test('private credentials, code indexes, people links and membership documents cannot be read directly', async () => {
  const db = context();
  for (const name of [credentialPath, 'sitecamV8MultiCodes/test_hash', 'sitecamV8MultiDevices/' + uid, linkPath(projects[0]), memberPath(projects[0]), invitePath(projects[0])]) {
    await assertFails(getDoc(doc(db, name)));
  }
});

test('direct writes cannot forge a membership, code, link, project, drawing, pin or notification', async () => {
  const db = context();
  for (const name of [credentialPath, 'sitecamV8MultiCodes/test_hash', 'sitecamV8MultiDevices/' + uid, linkPath(projects[0]), memberPath(projects[0]), invitePath(projects[0]), projectPath(projects[0]), projectPath(projects[0]) + '/drawings/drawing_1', projectPath(projects[0]) + '/drawings/drawing_1/pins/pin_1', projectPath(projects[0]) + '/notifications/event_1']) {
    await assertFails(setDoc(doc(db, name), { active: true, enabled: true }));
  }
});

test('notification reads require a bounded list of at most 20 and cannot fetch single records', async () => {
  const db = context(), notifications = collection(db, projectPath(projects[0]) + '/notifications');
  await assertSucceeds(getDocs(query(notifications, limit(20))));
  await assertFails(getDocs(query(notifications, limit(21))));
  await assertFails(getDocs(notifications));
  await assertFails(getDoc(doc(notifications, 'event_1')));
});

test('unauthenticated and unrelated anonymous identities cannot read project content', async () => {
  await contentAccess(projects[0], false, env.unauthenticatedContext().firestore());
  await contentAccess(projects[0], false, context('unrelated_device'));
});

test('a revoked drawing listener is denied on its next update without receiving changed content', { timeout: 15000 }, async () => {
  let off;
  let firstResolve, firstReject, errorResolve;
  let changedContentReceived = false;
  const first = new Promise((resolve, reject) => { firstResolve = resolve; firstReject = reject; });
  const denied = new Promise(resolve => { errorResolve = resolve; });
  const timer = setTimeout(() => errorResolve(new Error('listener revocation timed out')), 10000);
  try {
    off = onSnapshot(collection(context(), projectPath(projects[0]) + '/drawings'), snap => {
      if (snap.docs.some(row => row.data().name === 'changed_after_revoke')) changedContentReceived = true;
      firstResolve();
    }, error => { firstReject(error); errorResolve(error); });
    await first;
    await patch(credentialPath, { enabled: false });
    await patch(projectPath(projects[0]) + '/drawings/drawing_1', { name: 'changed_after_revoke' });
    const error = await denied;
    assert.equal(error.code, 'permission-denied', error.message);
    assert.equal(changedContentReceived, false);
  } finally {
    clearTimeout(timer);
    if (off) off();
  }
});

test('delegated administrator needs an active verified Google identity and cannot edit access documents directly', async()=>{
  const email='delegate@example.test';
  const grant='sitecamV8Administrators/'+email;
  const auth=(name,verified,provider)=>env.authenticatedContext(name,{
    email:'Delegate@example.test',email_verified:verified,firebase:{sign_in_provider:provider},
  }).firestore();
  const delegate=auth('google_delegate',true,'google.com');
  await assertFails(getDocs(collection(delegate,'sitecamV8Projects')));
  await replace(grant,{email,active:true});
  await assertSucceeds(getDocs(collection(delegate,'sitecamV8Projects')));
  await contentAccess(projects[0],true,delegate);
  await assertFails(getDoc(doc(delegate,grant)));
  await assertFails(setDoc(doc(delegate,grant),{email,active:false}));
  await assertFails(getDocs(collection(auth('unverified',false,'google.com'),'sitecamV8Projects')));
  await assertFails(getDocs(collection(auth('password',true,'password'),'sitecamV8Projects')));
  await patch(grant,{active:false});
  await assertFails(getDocs(collection(delegate,'sitecamV8Projects')));
  await contentAccess(projects[0],false,delegate);
  const owner=env.authenticatedContext('admin_1',{email:'admin@example.test',email_verified:true,firebase:{sign_in_provider:'google.com'}}).firestore();
  await assertSucceeds(getDocs(collection(owner,'sitecamV8Projects')));
});
