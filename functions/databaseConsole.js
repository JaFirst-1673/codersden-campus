const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { DocumentReference, FieldValue, GeoPoint, Timestamp, v1 } = require('firebase-admin/firestore');
const { isDeepStrictEqual } = require('node:util');
const { requireAccount } = require('./access');

const PAGE_SIZE = 25;
const TYPE = '$firestore';
const protectedCollections = new Set([
  'certificates','awardVersions','awardSettings','awardAudit',
  'profileEvents','profileControl','studentAvatarReviews','_trash', 'admin_audit_log', 'classInCredentials', 'privacyConsents', 'privacyPreferences', 'studentPersonalProfiles',
  'learnerAssignments', 'learnerExams', 'learnerLessons', 'examAuthorDrafts', 'assistantUsage', 'examMonitoring', 'exams', 'examResults', 'parentExamRevisions',
]);
const accountFields = new Set(['role', 'roles', 'email', 'uid', 'forcePasswordChange', 'passwordChangedAtSeconds', 'passwordResetLock', 'accessSuspended', 'accessChangedAtSeconds', 'accessChangeLease', 'studentProfileComplete', 'studentProfileVersion']);
const secretField = field => /password|passphrase|private.?key|api.?key|secret|access.?token|refresh.?token|^token$|authorization|cookie/i.test(field);
const workTitleFields = {
  assignmentId: ['assignmentTitle', 'assignmentName'],
  examId: ['examTitle', 'examName'],
  projectId: ['projectTitle', 'projectName'],
  lessonId: ['lessonTitle', 'lessonName'],
  materialId: ['materialTitle', 'materialName'],
  questionId: ['questionTitle'],
};
const storedWorkTitles = Object.values(workTitleFields).flat();
const servicePageFields = [
  'displayName', 'fullName', 'userName', 'studentName', 'className', 'subjectName', 'title', 'name', 'label',
  'status', 'type', 'hocPhan', 'buoi', 'email', 'personalEmail', 'message', 'originalCollection', 'originalId', 'collectionName', 'docId',
  'createdAt', 'updatedAt', 'startedAt', 'enteredAt', 'deletedAt', 'submittedAt', 'dueDate',
  ...storedWorkTitles, 'context.resourceTitle', 'context.resourceType',
];
const relationships = {
  users: ['studentId','teacherId','userId','parentId','createdBy','updatedBy','receiverId','senderId','ownerId','assigneeId','assignedTo','adminId','handledBy','uid','studentIds','teacherIds','parentIds','memberIds','studentAttendance','studentScores','studentEvaluations','periodicStudentReports'],
  classes: ['classId','classIds'],
  subjects: ['subjectId','subjectIds'],
  exams: ['examId','examIds'],
  assignments: ['assignmentId','assignmentIds'],
  lessons: ['lessonId','lessonIds'],
  capstone_projects: ['projectId','projectIds'],
  submissions: ['submissionId','submissionIds'],
  learning_materials: ['materialId','materialIds'],
  risk_cases: ['caseId','caseIds'],
  question_bank: ['questionId','questionIds'],
};
const referenceCollections = new Map(Object.entries(relationships).flatMap(([collection, fields]) =>
  fields.map(field => [field, collection])));
const keyedUserFields = new Set(['studentAttendance','studentScores','studentEvaluations','periodicStudentReports']);
const identityCollection = {
  learnerLessons:'users', privacyConsents:'users', privacyPreferences:'users', pcap_progress:'users', studentPersonalProfiles:'users',
  student_portfolios:'users', assistantUsage:'users', pcap_mock_attempts:'users', classInCredentials:'classes',
};
const ownIdentityCollection = collection => Object.hasOwn(identityCollection, collection) ? identityCollection[collection]
  : ['examMonitoring','learnerExams'].includes(collection) ? 'exams' : null;
const pageFields = [...new Set([...servicePageFields, ...referenceCollections.keys()])];
let firestoreClient;

const tagged = (type, value) => ({ [TYPE]: type, value });
const plain = value => value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const entries = object => Object.entries(object);
function inputError(message) { throw new HttpsError('invalid-argument', message); }

function pathParts(path, document) {
  const parts = typeof path === 'string' && path.length <= 6000 ? path.split('/') : [];
  if (!parts.length || Boolean(parts.length % 2 === 0) !== document
      || parts.some(part => !part || part === '.' || part === '..' || /^__.*__$/.test(part)
        || Buffer.byteLength(part) > 1500)) inputError('Đường dẫn Firestore không hợp lệ.');
  return parts;
}
function keyValid(id) {
  if (typeof id !== 'string' || id.includes('/')) inputError('Mã bản ghi không hợp lệ.');
  pathParts(id, false);
}

function pack(value) {
  if (value instanceof Timestamp) return tagged('timestamp', [value.seconds, value.nanoseconds]);
  if (value instanceof GeoPoint) return tagged('geopoint', [value.latitude, value.longitude]);
  if (value instanceof DocumentReference) return tagged('reference', value.path);
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return tagged('bytes', Buffer.from(value).toString('base64'));
  if (value?.constructor?.name === 'VectorValue') return tagged('vector', value.toArray());
  if (typeof value === 'number' && !Number.isFinite(value)) return tagged('number', String(value));
  if (Array.isArray(value)) return value.map(pack);
  if (plain(value)) {
    const fields = Object.fromEntries(entries(value).map(([field, item]) =>
      [field, secretField(field) ? tagged('redacted', null) : pack(item)]));
    return Object.hasOwn(fields, TYPE) ? tagged('map', fields) : fields;
  }
  return value;
}

function unpack(value, db) {
  if (Array.isArray(value)) return value.map(item => unpack(item, db));
  if (!plain(value)) return value;
  if (Object.hasOwn(value, TYPE)) {
    if (Object.keys(value).length !== 2 || !Object.hasOwn(value, 'value')) inputError('Định dạng kiểu dữ liệu không hợp lệ.');
    const data = value.value;
    switch (value[TYPE]) {
      case 'timestamp':
        if (!Array.isArray(data) || data.length !== 2 || !data.every(Number.isInteger)) inputError('Mốc thời gian không hợp lệ.');
        return new Timestamp(...data);
      case 'geopoint':
        if (!Array.isArray(data) || data.length !== 2 || !data.every(Number.isFinite)) inputError('Tọa độ không hợp lệ.');
        return new GeoPoint(...data);
      case 'reference': pathParts(data, true); return db.doc(data);
      case 'bytes':
        if (typeof data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) inputError('Dữ liệu nhị phân không hợp lệ.');
        return Buffer.from(data, 'base64');
      case 'vector':
        if (!Array.isArray(data) || !data.every(Number.isFinite)) inputError('Vector không hợp lệ.');
        return FieldValue.vector(data);
      case 'number':
        if (!['NaN','Infinity','-Infinity'].includes(data)) inputError('Số đặc biệt không hợp lệ.');
        return Number(data);
      case 'map':
        if (!plain(data)) inputError('Bản đồ dữ liệu không hợp lệ.');
        return unpackFields(data, db);
      default: inputError('Trường được bảo vệ hoặc kiểu dữ liệu không hợp lệ.');
    }
  }
  return unpackFields(value, db);
}

function unpackFields(value, db) {
  return Object.fromEntries(entries(value).map(([field, item]) => {
    if (!field || ['__proto__', 'prototype', 'constructor'].includes(field) || secretField(field)) {
      inputError('Tên trường không hợp lệ hoặc trường được bảo vệ.');
    }
    return [field, unpack(item, db)];
  }));
}
function hasSecret(value) {
  if (Array.isArray(value)) return value.some(hasSecret);
  return plain(value) && entries(value).some(([field, data]) => secretField(field) || hasSecret(data));
}
function protectedFields(data, root) {
  return Object.keys(data).filter(field => secretField(field) || hasSecret(data[field])
    || (root === 'users' && accountFields.has(field)) || (root === 'classes' && field === 'classInConfigured'));
}

function permissions(path) {
  const [root, , child] = path.split('/');
  const readOnly = protectedCollections.has(root) || (root === 'submissions' && child === 'attempts');
  return { edit: !readOnly, create: !readOnly && root !== 'users', delete: !readOnly && root !== 'users' };
}

const firstName = (...values) => values.find(item => typeof item === 'string' && item.trim())?.trim().slice(0, 220);
const nameFields = ['displayName','fullName','userName','studentName','className','subjectName','title','name','label','email'];
const displayName = value => firstName(...nameFields.map(key => value?.[key]));
function referencePath(field, value) {
  const target = referenceCollections.get(field);
  return typeof value === 'string' && value && !value.includes('/') && Buffer.byteLength(value) <= 1500
    && value !== '.' && value !== '..' && !/^__.*__$/.test(value) && target ? `${target}/${value}` : null;
}

function gatherReferences(value, paths, field) {
  if (paths.size >= 250) return;
  if (value instanceof DocumentReference) paths.add(value.path);
  else if (value?.[TYPE] === 'reference' && typeof value.value === 'string') paths.add(value.value);
  else if (typeof value === 'string') {
    const path = referencePath(field, value);
    if (path) paths.add(path);
  } else if (Array.isArray(value)) {
    for (const item of value) gatherReferences(item, paths, field);
  } else if (plain(value)) {
    for (const [key, item] of entries(value)) {
      if (paths.size >= 250) break;
      if (secretField(key)) continue;
      if (keyedUserFields.has(field)) {
        const path = referencePath(field, key);
        if (path) paths.add(path);
      }
      gatherReferences(item, paths, key);
    }
  }
}

async function lookupNames(db, paths) {
  if (!paths.size) return {};
  const input = [...paths].slice(0, 250);
  const names = {};
  for (let i = 0; i < input.length; i += 50) {
    const refs = input.slice(i, i + 50).map(path => db.doc(path));
    const snaps = await db.getAll(...refs, {
      fieldMask: [...nameFields, ...storedWorkTitles, 'buoi', 'hocPhan'],
    });
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data();
      const name = displayName(data) || firstName(...storedWorkTitles.map(field => data[field]))
        || (data.buoi ? `Buổi ${data.buoi}${data.hocPhan ? ` · Học phần ${data.hocPhan}` : ''}` : null);
      if (name) names[snap.ref.path] = name;
    }
  }
  return names;
}

function relatedWorkTitles(data, names) {
  return Object.fromEntries(Object.entries(workTitleFields).flatMap(([field, aliases]) => {
    const value = data[field];
    const path = value?.$firestore === 'reference' ? value.value
      : value instanceof DocumentReference ? value.path : referencePath(field, value);
    const snapshot = data.context?.resourceType && `${data.context.resourceType}Id` === field
      ? data.context.resourceTitle : undefined;
    const title = firstName(names[path], ...aliases.map(alias => data[alias]), snapshot);
    return title ? [[field, title]] : [];
  }));
}

function recordLabel(collection, id, data, names) {
  if (collection === 'submissions') {
    return firstName(names[referencePath('studentId', data.studentId)], data.studentName, data.fullName) || null;
  }
  if (displayName(data)) return displayName(data);
  if (data.buoi) return `Buổi ${data.buoi}${data.hocPhan ? ` · Học phần ${data.hocPhan}` : ''}`;
  const ownCollection = ownIdentityCollection(collection);
  const related = ['studentId','userId','classId','subjectId','examId','assignmentId','projectId','lessonId','receiverId']
    .map(field => names[referencePath(field, data[field])]).filter(Boolean);
  const identity = ownCollection && names[`${ownCollection}/${id}`];
  return [...new Set([identity, ...related].filter(Boolean))].slice(0, 2).join(' · ') || null;
}

function preview(data) {
  const result = {};
  for (const field of pageFields) {
    if (keyedUserFields.has(field)) continue;
    const value = data[field];
    if (typeof value === 'string') result[field] = value.slice(0, 220);
    else if (Array.isArray(value) && referenceCollections.has(field)) result[field] = value.filter(v => typeof v === 'string').slice(0, 12);
    else if (typeof value === 'number' || typeof value === 'boolean' || value instanceof Timestamp) result[field] = pack(value);
    else if (value instanceof DocumentReference && referenceCollections.has(field)) result[field] = pack(value);
  }
  if (data.context?.resourceTitle) {
    result.context = { resourceTitle: firstName(data.context.resourceTitle) || null, resourceType: firstName(data.context.resourceType) || null };
  }
  return result;
}

async function browse(db, path, cursor) {
  const parts = pathParts(path, false);
  if (cursor != null && (typeof cursor !== 'string' || cursor.length > 6000)) inputError('Trang tiếp theo không hợp lệ.');
  const collection = parts.at(-1);
  const parent = `projects/${db.projectId}/databases/${db.databaseId}/documents${parts.length > 1 ? '/' + parts.slice(0, -1).join('/') : ''}`;
  firestoreClient ||= new v1.FirestoreClient();
  const [documents, next] = await firestoreClient.listDocuments({
    parent, collectionId: collection, pageToken: cursor || undefined,
    pageSize: PAGE_SIZE, showMissing: true, mask: { fieldPaths: [] },
  }, { autoPaginate: false });
  if (documents.length === 0) return { records: [], next: next?.pageToken || null, names: {}, permissions: permissions(path) };
  const marker = '/documents/';
  const refs = documents.map(item => db.doc(item.name.slice(item.name.indexOf(marker) + marker.length)));
  const found = await db.getAll(...refs, { fieldMask: pageFields.filter(field => !keyedUserFields.has(field)) });
  const links = new Set();
  const rows = found.map(snapshot => {
    const data = preview(snapshot.data() || {});
    gatherReferences(data, links);
    const identity = ownIdentityCollection(collection);
    if (identity) links.add(`${identity}/${snapshot.id}`);
    return { id: snapshot.id, exists: snapshot.exists, data };
  });
  const names = await lookupNames(db, links);
  return { records: rows.map(row => ({ ...row, title: recordLabel(collection, row.id, row.data, names),
    relatedWorkTitles: relatedWorkTitles(row.data, names) })),
    next: next?.pageToken || null, names, permissions: permissions(path) };
}

const searchText = value => String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

async function search(db, path, cursor, term) {
  if (typeof term !== 'string' || !term.trim() || term.length > 160) inputError('Nhập từ khóa từ 1 đến 160 ký tự.');
  const needle = searchText(term.trim());
  const result = { records: [], names: {}, scanned: 0, next: cursor, permissions: permissions(path) };
  for (let batch = 0; batch < 8; batch += 1) {
    const page = await browse(db, path, result.next);
    result.next = page.next;
    result.scanned += page.records.length;
    for (const row of page.records) {
      const values = [row.title, row.id, ...Object.values(row.relatedWorkTitles)];
      const links = new Set();
      gatherReferences(row.data, links);
      for (const key of links) values.push(page.names[key]);
      for (const value of Object.values(row.data)) {
        if (typeof value === 'string' || typeof value === 'number') values.push(value);
      }
      if (!values.some(value => searchText(value).includes(needle))) continue;
      result.records.push(row);
      for (const key of links) if (page.names[key]) result.names[key] = page.names[key];
    }
    if (!result.next || result.records.length >= PAGE_SIZE) break;
  }
  return result;
}

async function readRecord(db, path) {
  const parts = pathParts(path, true);
  const ref = db.doc(path);
  const [snapshot, children] = await Promise.all([ref.get(), ref.listCollections()]);
  const data = snapshot.data() || {};
  const links = new Set();
  gatherReferences(data, links);
  const identity = ownIdentityCollection(parts.at(-2));
  if (identity) links.add(`${identity}/${ref.id}`);
  const names = await lookupNames(db, links);
  return { id: ref.id, path, exists: snapshot.exists, collections: children.map(item => item.path), names,
    title: recordLabel(parts.at(-2), ref.id, data, names), relatedWorkTitles: relatedWorkTitles(data, names), data: pack(data),
    revision: snapshot.updateTime ? [snapshot.updateTime.seconds, snapshot.updateTime.nanoseconds].join(':') : null,
    lockedFields: protectedFields(data, parts[0]), permissions: permissions(path) };
}

function audit(db, tx, account, action, path, changedFields = []) {
  const bits = path.split('/');
  const ref = db.collection('admin_audit_log').doc();
  tx.create(ref, { action, collectionName: bits.slice(0, -1).join('/'), docId: bits.at(-1), path, changedFields,
    adminId: account.uid, adminName: account.user.displayName || 'Quản trị viên', createdAt: new Date().toISOString() });
}

async function mutate(account, data) {
  const { db } = account;
  const { action, path } = data;
  const parts = pathParts(path, action !== 'create');
  if (!permissions(path)[action]) throw new HttpsError('permission-denied', 'Bộ dữ liệu này được quản lý qua chức năng riêng.');
  if (action !== 'delete' && !plain(data.fields)) inputError('Dữ liệu bản ghi phải là một đối tượng.');
  if (action === 'create' && data.id) keyValid(data.id);
  const target = action === 'create' ? db.collection(path).doc(data.id || undefined) : db.doc(path);
  const trash = action === 'delete' ? db.collection('_trash').doc() : null;
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(target);
    if (action === 'create') {
      if (snapshot.exists) throw new HttpsError('already-exists', 'Mã bản ghi đã tồn tại.');
      if (protectedFields(data.fields, parts[0]).length) inputError('Dữ liệu chứa trường được bảo vệ.');
      const fields = unpackFields(data.fields, db);
      tx.create(target, fields);
      audit(db, tx, account, action, target.path, Object.keys(fields));
      return;
    }
    if (!snapshot.exists) throw new HttpsError('not-found', 'Bản ghi không còn tồn tại.');
    const revision = [snapshot.updateTime.seconds, snapshot.updateTime.nanoseconds].join(':');
    if (revision !== data.revision) throw new HttpsError('aborted', 'Bản ghi vừa được thay đổi. Mở lại bản ghi để xem phiên bản mới.');
    const old = snapshot.data();
    if (action === 'delete') {
      if (data.confirmation !== target.id) inputError('Mã xác nhận không khớp.');
      tx.create(trash, { originalCollection: target.parent.path, originalId: target.id,
        recordTitle: displayName(old) || null, data: old,
        deletedBy: account.uid, deletedByName: account.user.displayName || 'Quản trị viên', deletedAt: new Date().toISOString() });
      tx.delete(target);
      audit(db, tx, account, action, target.path);
      return;
    }
    const locked = new Set(protectedFields(old, parts[0]));
    const newData = {};
    const fieldNames = new Set([...Object.keys(old), ...Object.keys(data.fields)]);
    const changed = [];
    for (const field of fieldNames) {
      const hasValue = Object.hasOwn(data.fields, field);
      const encoded = pack(old[field]);
      if (locked.has(field)) {
        if (hasValue && !isDeepStrictEqual(data.fields[field], encoded) && !secretField(field)) {
          inputError('Không thể thay đổi trường được bảo vệ.');
        }
        Object.defineProperty(newData, field, { value: old[field], enumerable: true });
      } else if (hasValue) {
        if (protectedFields({ [field]: data.fields[field] }, parts[0]).length) inputError('Dữ liệu chứa trường được bảo vệ.');
        if (['__proto__','prototype','constructor'].includes(field) || !field) inputError('Tên trường không hợp lệ.');
        const unchanged = Object.hasOwn(old, field) && isDeepStrictEqual(encoded, data.fields[field]);
        Object.defineProperty(newData, field, { value: unchanged ? old[field] : unpack(data.fields[field], db), enumerable: true });
        if (!unchanged) changed.push(field);
      } else {
        changed.push(field);
      }
    }
    if (!changed.length) return;
    tx.set(target, newData);
    audit(db, tx, account, action, target.path, changed);
  });
  return { id: target.id, path: target.path };
}

async function trashAction(account, data) {
  const { db } = account;
  keyValid(data.id);
  const ref = db.collection('_trash').doc(data.id);
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new HttpsError('not-found', 'Mục này đã được xử lý.');
    const item = snapshot.data();
    pathParts(item.originalCollection, false);
    keyValid(item.originalId);
    const target = db.collection(item.originalCollection).doc(item.originalId);
    if (!permissions(target.path).create) throw new HttpsError('permission-denied', 'Khôi phục bản ghi này qua chức năng quản lý tương ứng.');
    if (data.action === 'restore') {
      if ((await tx.get(target)).exists) throw new HttpsError('already-exists', 'Đã có bản ghi cùng mã.');
      tx.create(target, item.data);
    } else if (data.confirmation !== item.originalId) inputError('Mã xác nhận không khớp.');
    tx.delete(ref);
    audit(db, tx, account, data.action, target.path);
    return { id: target.id };
  });
}

async function databaseConsoleHandler(request) {
  const account = await requireAccount(request, ['admin']);
  const { db } = account;
  const data = request.data || {};
  switch (data.action) {
    case 'catalog': return { collections: (await db.listCollections()).map(item => item.path) };
    case 'list': return browse(db, data.path, data.cursor);
    case 'search': return search(db, data.path, data.cursor, data.term);
    case 'read': return readRecord(db, data.path);
    case 'create': case 'edit': case 'delete': return mutate(account, data);
    case 'restore': case 'permanent_delete': return trashAction(account, data);
    case 'trash': case 'audit': {
      const trash = data.action === 'trash';
      const snapshot = await db.collection(trash ? '_trash' : 'admin_audit_log')
        .orderBy(trash ? 'deletedAt' : 'createdAt', 'desc').limit(100)
        .select('originalCollection','originalId','deletedByName','deletedAt','recordTitle',
          'createdAt','adminName','action','collectionName','docId','path','changedFields').get();
      return { records: snapshot.docs.map(item => ({ id: item.id, ...pack(item.data()) })) };
    }
    default: inputError('Thao tác không hợp lệ.');
  }
}

exports.databaseConsole = onCall({ enforceAppCheck: true, timeoutSeconds: 60 }, databaseConsoleHandler);
exports.databaseConsoleHandler = databaseConsoleHandler;
exports.pack = pack;
exports.unpack = unpack;
