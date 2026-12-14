const { test } = require('node:test');
const assert = require('node:assert/strict');
const { transition, describe } = require('./studentDevices');
const { assertCurrentPasswordSession } = require('./access');
const check = (state, id, login) => transition(state, { type: 'check', id, login, label: 'Chrome' }, 1000);
test('student binding persists across logins and only the approved request replaces it', () => {
  const first = check(null,'a',10).record;
  const next = check(first,'a',11).record;
  assert.equal(check(next,'a',10).status,'replaced');
  const pending = check(next,'b',12).record;
  assert.equal(pending.active,'a');
  assert.equal(check(pending,'b',12).status,'pending');
  const approve = { type:'approve', id:'b', active:'a', requestId:pending.devices[0].requestId, admin:'admin' };
  const approved = transition(pending,approve,1100);
  assert.equal(approved.record.active,'b');
  assert.equal(approved.session,12);
  assert.equal(check(approved.record,'a',11).status,'replaced');
  assert.equal(check(approved.record,'a',13).status,'pending');
  assert.throws(()=>transition(approved.record,approve,1200));
  const denied = transition(pending,{...approve,type:'reject'},1100);
  assert.equal(check(denied.record,'b',12).status,'rejected');
  assert.equal(denied.record.active,'a');
  assert.equal(check(denied.record,'b',13).status,'pending');
});
test('student session check does not lock staff or parents', () => {
  for(const role of ['parent','teacher','admin']) assertCurrentPasswordSession({role,deviceLogin:10},{auth_time:12});
  assert.throws(()=>assertCurrentPasswordSession({role:'student',deviceLogin:10},{auth_time:12}));
  const bound = {role:'student',deviceLogin:10,deviceRevision:'active'};
  assert.throws(()=>assertCurrentPasswordSession(bound,{auth_time:10}));
  assert.throws(()=>assertCurrentPasswordSession(bound,{auth_time:10,campusLogin:10,campusSession:'old'}));
  assertCurrentPasswordSession(bound,{auth_time:11,campusLogin:10,campusSession:'active'});
  assert.equal(describe('Android Chrome/124'),'Chrome · Android');
});

test('pending expiry is fixed at 24 hours and never extended by a refresh', () => {
  const start = 100000;
  const state = check(null, 'a', 1).record;
  const ask = { type:'check', id:'b', login:2, label:'Safari' };
  const req = transition(state, ask, start).record;
  const expiry = start + 86400000;
  const refresh = transition(req, ask, expiry - 1).record;
  assert.equal(refresh.devices[0].expiresAt, expiry);
  const decision = { type:'approve', id:'b', requestId:req.devices[0].requestId, active:'a', admin:'admin' };
  const late = transition(refresh, decision, expiry);
  assert.equal(late.error, 'stale');
  assert.equal(late.record.active, 'a');
  assert.equal(transition(late.record, ask, expiry + 1).status, 'expired');
  assert.equal(transition(req, decision, start + 1, 3).status, 'invalidated');
});

test('one approval cancels other pending devices and keeps all decisions', () => {
  let state = check(null,'a',1).record;
  const apply = data => { state = transition(state, data, 2000).record; };
  const decide = (type,id) => apply({type,id,active:state.active,admin:'manager',requestId:state.devices.find(d=>d.id===id).requestId});
  state = check(state,'b',2).record;
  decide('reject','b');
  state = check(state,'b',3).record;
  state = check(state,'c',4).record;
  decide('approve','b');
  assert.equal(check(state,'c',4).status,'cancelled');
  assert.equal(state.devices.filter(d=>d.status==='pending').length,0);
  assert.deepEqual(state.events.filter(e=>e.code==='b').map(e=>e.type),['approved','pending','rejected','pending']);
  assert.equal(state.events[0].admin,'manager');
});

test('another tab cannot clear a live draft, upload or exam warning', () => {
  const state = check(check(null,'a',1).record,'b',2).record;
  const decision = { type:'approve',id:'b',active:'a',admin:'manager',requestId:state.devices[0].requestId };
  for (const mode of ['exam','upload','draft','assignment']) {
    const pulse = {type:'pulse',id:'a',login:1,tab:'1',mode};
    const first = transition(state,pulse,2000).record;
    const next = transition(first,{...pulse,tab:'2',mode:'idle'},2100).record;
    assert.throws(()=>transition(next,decision,2200),e=>e.details.mode===mode);
    assert.equal(transition(next,decision,93000).record.active,'b');
    const done = transition(next,{...pulse,mode:'away'},2300).record;
    assert.equal(transition(done,decision,2400).record.active,'b');
  }
});

test('browser proof binds the registered public key to this login and installation', () => {
  const { generateKeyPairSync, sign, createHash } = require('node:crypto');
  const { deviceProof } = require('./deviceProof');
  const pair = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const secret = 'b'.repeat(64);
  const hash = createHash('sha256').update('fixture').digest('hex');
  const publicKey = pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const signature = sign('sha256', Buffer.from('campus-v2:' + secret + ':' + hash),
    { key: pair.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64');
  const request = { data: { publicKey, signature, secret }, rawRequest: { headers: { authorization: 'Bearer fixture' } } };
  assert.equal(deviceProof(request), publicKey);
  assert.throws(() => deviceProof({ ...request, data: { ...request.data, secret: 'c'.repeat(64) } }));
  assert.throws(() => deviceProof({ ...request, rawRequest: { headers: { authorization: 'Bearer other' } } }));
});

test('expired password approvals cannot replace an existing browser', () => {
  const existing = check(null, 'a', 10).record;
  const pending = check(existing, 'b', 11).record;
  const reset = transition(pending, { type: 'passwordChanged' }, 12000, 12).record;
  assert.equal(reset.active, 'a');
  assert.equal(reset.devices.find(d => d.id === 'b').reason, 'invalidated');
  assert.equal(check(reset, 'b', 13).status, 'pending');
});

test('approve a second browser, revoke it individually, then transfer all access', () => {
  const decide = (state,type,id) => transition(state,{type,id,active:state.active,
    requestId:state.devices.find(d=>d.id===id).requestId,admin:'admin'},1200).record;
  const first = check(null,'a',10).record;
  const two = decide(check(first,'b',11).record,'addBrowser','b');
  const allowed = state => state.devices.filter(d=>d.status==='approved').map(d=>d.id).sort();
  assert.deepEqual(allowed(two),['a','b']);
  assert.equal(two.active,'a');
  assert.equal(check(two,'b',12).status,'approved');
  assert.deepEqual(allowed(decide(two,'revokeBrowser','b')),['a']);
  assert.deepEqual(allowed(decide(check(two,'c',12).record,'approve','c')),['c']);
});
