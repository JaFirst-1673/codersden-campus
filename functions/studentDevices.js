const { createHash, randomUUID } = require('node:crypto');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { requireAccount, requiresStudentPhoto } = require('./access');

const { deviceProof } = require('./deviceProof');
const digest = text => createHash('sha256').update(text).digest('hex');
function describe(agent) {
  const ua = String(agent || '').slice(0, 512);
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' :
    /OPR/.test(ua) ? 'Opera' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Trình duyệt khác';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPod/.test(ua) ? 'iPhone' :
    /iPad|Macintosh.*Mobile/.test(ua) ? 'iPad' : /Windows/.test(ua) ? 'Windows' :
    /Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Hệ điều hành khác';
  return browser + ' · ' + os;
}

const DAY = 86400000;
const LIVE = 90000;
const priorities = ['idle', 'assignment', 'draft', 'upload', 'exam'];

function transition(record, action, now, cutoff = 0) {
  const devices = [...(record?.devices || [])];
  const events = [...(record?.events || [])];
  let active = record?.active;
  let activity = (record?.activity || []).filter(item => now - item.at < LIVE);
  const log = (type, d, admin = null) => {
    events.unshift({ type, at: now, code: d.id.slice(0, 8), label: d.label, admin });
  };
  // Keep terminal status compatible with older clients while recording the reason.
  function close(i, reason) {
    const d = devices[i];
    devices[i] = { ...d, status: 'rejected', reason, decisionAt: now, decidedBy: null };
    log(reason, d);
  }
  devices.forEach((d, i) => {
    if (d.status !== 'pending') return;
    if (d.login < cutoff || (action.type === 'passwordChanged' && d.login <= cutoff)) close(i, 'invalidated');
    else if (now >= (d.expiresAt || d.login * 1000 + DAY)) close(i, 'expired');
  });
  const index = devices.findIndex(d => d.id === action.id);
  const old = devices[index];
  const result = (status, session, error) => ({
    status, session, error,
    record: { active, devices, events: events.slice(0, 200), activity, updatedAt: now },
  });
  const unchanged = status => events.length !== (record?.events?.length || 0) ? result(status) : { status };
  let device, session;
  if (action.type === 'passwordChanged') return unchanged('updated');
  if (action.type === 'pulse') {
    if (!old || old.status !== 'approved' || old.login !== action.login) return unchanged('replaced');
    activity = activity.filter(item => item.tab !== action.tab);
    if (action.mode !== 'away') {
      activity.unshift({ tab: action.tab, mode: action.mode, at: now });
      activity = activity.slice(0, 20);
      devices[index] = { ...old, lastSeen: now };
    }
    const status = result('approved');
    status.record.updatedAt = record.updatedAt;
    return status;
  }
  if (action.type === 'check') {
    if (!active) active = action.id;
    const allowed = active === action.id || old?.status === 'approved';
    const sameLogin = old?.login === action.login;
    if (old && action.login < old.login) return unchanged('replaced');
    if (old && !allowed && sameLogin && ['rejected', 'replaced'].includes(old.status)) {
      return unchanged(old.reason || old.status);
    }
    const status = allowed ? 'approved' : 'pending';
    if (old && old.publicKey === action.publicKey && sameLogin && old.status === status && now - old.lastSeen < 60000) return unchanged(status);
    if (old?.status === 'pending' && !sameLogin) log('superseded', old);
    device = {
      id: action.id, ...(action.publicKey ? { publicKey: action.publicKey } : {}), label: action.label, status, login: action.login,
      firstSeen: old?.firstSeen || now, lastSeen: now,
      attempts: (old?.attempts || 0) + (sameLogin ? 0 : 1),
      requestId: sameLogin ? old.requestId : randomUUID(),
      ...(!allowed ? { expiresAt: sameLogin ? old.expiresAt || old.login * 1000 + DAY : now + DAY } : {}),
      ...(allowed && old?.browserRevision ? { browserRevision: old.browserRevision } : {}),
      ...(allowed && old?.decisionAt ? { decisionAt: old.decisionAt, decidedBy: old.decidedBy } : {}),
    };
    if (!sameLogin) log(allowed ? (old ? 'login' : 'linked') : 'pending', device);
    if (allowed) session = action.login;
  } else {
    const revoke = action.type === 'revokeBrowser';
    if (revoke && action.id === active) throw new HttpsError('failed-precondition', 'Hãy dùng chức năng chuyển máy.');
    if (!old || old.status !== (revoke ? 'approved' : 'pending') || old.requestId !== action.requestId || active !== action.active) {
      if (old?.reason && old.requestId === action.requestId) return result(old.reason, null, 'stale');
      throw new HttpsError('failed-precondition', 'Yêu cầu đã thay đổi. Vui lòng kiểm tra lại.');
    }
    const add = action.type === 'addBrowser';
    const approve = action.type === 'approve' || add;
    const decision = { decisionAt: now, decidedBy: action.admin };
    device = { ...old, ...decision, status: approve ? 'approved' : revoke ? 'replaced' : 'rejected' };
    if (approve || revoke) {
      const mode = priorities.slice().reverse().find(m => activity.some(item => item.mode === m));
      if (['exam', 'upload', 'draft'].includes(mode) || (mode === 'assignment' && action.ack !== mode)) {
        throw new HttpsError('failed-precondition', 'Học sinh đang làm bài. Hãy kiểm tra lại.', { mode });
      }
      if (add) {
        device.browserRevision = randomUUID();
        session = old.login;
      } else if (!revoke) {
        devices.forEach((d, i) => {
          if (d.status === 'approved') {
            devices[i] = { ...d, status: 'replaced', ...decision };
            log('replaced', devices[i], action.admin);
          } else if (i !== index && d.status === 'pending') close(i, 'cancelled');
        });
        active = action.id;
        session = old.login;
        activity = [];
      }
    }
    log(add ? 'added' : revoke ? 'revoked' : device.status, device, action.admin);
  }
  if (index !== -1) devices.splice(index, 1);
  devices.unshift(device);
  if (devices.length > 50) {
    const last = devices.findLastIndex(d => ['replaced','rejected'].includes(d.status));
    if (last < 0) throw new HttpsError('resource-exhausted', 'Quá nhiều yêu cầu. Hãy liên hệ quản trị viên.');
    devices.splice(last, 1);
  }
  return result(device.status, session);
}

function deviceNotice(previous, record, action) {
  const device = record.devices.find(item => item.id === action.id);
  if (!device || device.reason || !device.requestId) return null;
  const old = previous?.devices?.find(item => item.id === device.id);
  if (action.type === 'check') {
    if (device.status !== 'pending' || old?.requestId === device.requestId) return null;
    if (old?.status === 'pending' && record.updatedAt - (previous.lastDeviceNotice || 0) < 300000) return null;
  } else if (!['approve', 'addBrowser', 'reject'].includes(action.type) || old?.status !== 'pending') return null;
  return { requestId: device.requestId, status: device.status, ...(action.type === 'addBrowser' ? { added: true } : {}), code: device.id.slice(0, 8),
    label: device.label, at: record.updatedAt, state: 'queued' };
}
exports.deviceNotice = deviceNotice;

async function handle(request) {
  const caller = request.auth?.uid;
  if (!caller) throw new HttpsError('unauthenticated', 'Vui lòng đăng nhập.');
  const data = request.data || {};
  const pulse = data.type === 'pulse';
  const changed = data.type === 'passwordChanged';
  if (pulse && (typeof data.tab !== 'string' || !/^[a-f0-9]{24}$/.test(data.tab || '') || ![...priorities, 'away'].includes(data.mode)))
    throw new HttpsError('invalid-argument', 'Hoạt động không hợp lệ.');
  const check = data.type === 'check' || pulse || changed;
  if (!check) {
    if (!['approve','addBrowser','revokeBrowser','reject'].includes(data.type) || !/^[\w-]{1,128}$/.test(data.uid || ''))
      throw new HttpsError('invalid-argument', 'Yêu cầu không hợp lệ.');
    await requireAccount(request, ['admin']);
  }
  const uid = check ? caller : data.uid;
  const claims = request.auth.token;
  const login = claims?.campusLogin || claims?.auth_time;
  const publicKey = data.type === 'check' ? deviceProof(request) : null;
  if (check && (!Number.isSafeInteger(login) || login <= 0 || !/^[a-f0-9]{64}$/.test(data.secret || '')))
    throw new HttpsError('invalid-argument', 'Không nhận diện được thiết bị.');
  const db = getFirestore();
  const profile = db.doc('users/' + uid);
  const ref = db.doc('studentDevices/' + uid);
  const action = check ? { type: data.type, tab: data.tab, mode: data.mode, id: digest(uid + ':' + data.secret), login,
    label: describe(request.rawRequest?.headers?.['user-agent']) } :
    { type: data.type, id: data.id, requestId: data.requestId, active: data.active, admin: caller, ack: data.ack };
  const account = pulse ? null : await getAuth().getUser(uid);
  const validFrom = Math.floor(Date.parse(account?.tokensValidAfterTime) / 1000) || 0;
  const response = await db.runTransaction(async tx => {
    const user = (await tx.get(profile)).data();
    const cutoff = Math.max(validFrom, user?.accessChangedAtSeconds || 0, user?.passwordChangedAtSeconds || 0);
    if (!user || !requiresStudentPhoto(user) || user.accessSuspended || account?.disabled ||
        user.forcePasswordChange || user.passwordResetLock?.recoverAt || user.passwordResetLock?.until > Date.now() || (check && !changed && login < cutoff)) {
      throw new HttpsError('permission-denied', 'Tài khoản không khả dụng.');
    }
    const previous = (await tx.get(ref)).data();
    const known = previous?.devices?.find(d => d.id === action.id);
    const extra = known?.status === 'approved' && previous.active !== action.id;
    const sessions = { ...(user.browserSessions || {}) };
    let revision = extra ? known.browserRevision : user.deviceRevision;
    const validRevision = revision && (extra ? sessions[revision] === login : user.deviceLogin === login);
    if (pulse && (!validRevision || revision !== data.revision || claims.campusSession !== revision)) return { status: 'replaced' };
    if (changed && known?.status !== 'approved') throw new HttpsError('permission-denied', 'Thiết bị không phù hợp.');
    if (data.type === 'check') {
      if (known?.publicKey && known.publicKey !== publicKey) return { status: 'keyChanged' };
      action.publicKey = publicKey;
      if (claims.campusSession && (!validRevision || claims.campusSession !== revision)) return { status: 'replaced' };
    }
    const result = transition(previous, action, Date.now(), cutoff);

    if (result.record) {
      const notice = deviceNotice(previous, result.record, action);
      if (notice) tx.create(db.collection('deviceMailQueue').doc(), { ...notice, uid });
      if (action.type === 'revokeBrowser') {
        delete sessions[known.browserRevision];
        tx.update(profile, { browserSessions: sessions });
      } else if (result.session && result.record.active !== action.id) {
        const browser = result.record.devices.find(d => d.id === action.id);
        if (!validRevision || action.type === 'addBrowser') {
          if (known?.browserRevision) delete sessions[known.browserRevision];
          revision = browser.browserRevision = randomUUID();
          sessions[revision] = result.session;
          tx.update(profile, { browserSessions: sessions });
        }
      } else if (result.session && (!validRevision || result.record.active !== previous?.active)) {
        revision = randomUUID();
        tx.update(profile, { deviceLogin: result.session, deviceRevision: revision,
          ...(result.record.active !== previous?.active ? { browserSessions: {} } : {}) });
      }
      tx.set(ref, { ...result.record, lastDeviceNotice: notice?.at || previous?.lastDeviceNotice || 0, name: user.displayName || user.email || uid });
    }
    return { status: result.status, revision: revision || null, code: action.id.slice(0, 8), stale: !!result.error };
  });
  if (response.stale) throw new HttpsError('failed-precondition', 'Yêu cầu không còn hiệu lực.');
  if (data.type === 'check' && response.status === 'approved') {
    if (!response.revision) throw new HttpsError('failed-precondition', 'Hãy đăng nhập lại.');
    if (claims.campusSession !== response.revision) {
      response.ticket = await getAuth().createCustomToken(uid, {
        campusSession: response.revision, campusLogin: login,
      });
    }
  }
  return response;
}
exports.transition = transition;
exports.describe = describe;
exports.studentDeviceAccess = onCall({ enforceAppCheck: true }, handle);
