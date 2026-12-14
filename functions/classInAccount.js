const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { requireAccount } = require('./access');
const { id, roles } = require('./proctoring/policy');

function isPathway(classroom) {
  return String(classroom?.type || classroom?.batchType || '').trim().toLowerCase() === 'pathway';
}

async function readClassInCredentials(db, transaction, classId) {
  const account = (await transaction.get(db.collection('classInCredentials').doc(classId))).data();
  return account ? { name: account.name, countryCode: account.countryCode, phone: account.phone, password: account.password } : null;
}

async function manageClassInAccount({ db, uid, user }, data) {
  const { classId, action } = data || {};
  id(classId, 'Mã lớp');
  if (!['readSummary', 'read', 'save'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Yêu cầu ClassIn không hợp lệ.');
  }
  const accountRoles = roles(user);
  const isAdmin = accountRoles.includes('admin');
  if (!isAdmin && (action === 'save' || !accountRoles.includes('teacher'))) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền thực hiện thao tác này.');
  }

  const classroomRef = db.collection('classes').doc(classId);
  const accountRef = db.collection('classInCredentials').doc(classId);
  return db.runTransaction(async transaction => {
    const classroom = (await transaction.get(classroomRef)).data();
    const assigned = classroom?.teacherId === uid
      || (Array.isArray(classroom?.teacherIds) && classroom.teacherIds.includes(uid));
    if (!isAdmin && !assigned) {
      throw new HttpsError('permission-denied', 'Bạn không phụ trách lớp này.');
    }
    if (!isPathway(classroom)) {
      throw new HttpsError('failed-precondition', 'ClassIn chỉ áp dụng cho lớp Pathway.');
    }

    if (action === 'readSummary' || action === 'read') {
      if (classroom.classInConfigured !== true) return { account: null };
      const account = await readClassInCredentials(db, transaction, classId);
      if (action === 'read' || !account) return { account };
      const { name, countryCode, phone } = account;
      return { account: { name, countryCode, phone } };
    }

    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const countryCode = typeof data.countryCode === 'string' ? data.countryCode.trim() : '';
    const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
    const password = data.password;
    if (name.length > 100 || (countryCode && !/^\+[0-9]{1,4}$/.test(countryCode)) || !/^[0-9]{5,20}$/.test(phone)
      || typeof password !== 'string' || !password.trim() || password.length > 256) {
      throw new HttpsError('invalid-argument', 'Kiểm tra lại số điện thoại và mật khẩu ClassIn.');
    }
    transaction.set(accountRef, { name, countryCode, phone, password });
    transaction.update(classroomRef, { classInConfigured: true });
    return { saved: true };
  });
}

exports.classInAccount = onCall(async request => {
  const account = await requireAccount(request, ['admin', 'teacher']);
  return manageClassInAccount(account, request.data);
});
exports.manageClassInAccount = manageClassInAccount;
exports.isPathway = isPathway;
exports.readClassInCredentials = readClassInCredentials;
