const { record, approvedPhoto } = require('./profileEvents');
const { reportLesson, reportClass, isMember } = require('./reportPrivacy');
const { getStorage } = require('firebase-admin/storage');
const { FieldValue } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { createHash, randomUUID } = require('node:crypto');
const { requireAccount, requiresStudentPhoto, studentPersonalProfileComplete } = require('./access');
const { id, roles } = require('./proctoring/policy');

const validFileName = (fileName) =>
  typeof fileName === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\.jpg$/.test(fileName);
const candidateFile = (uid, fileName) => getStorage().bucket().file(`student-avatar-uploads/${uid}/${fileName}`);
const imageHash = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function avatarBytes(file) {
  const [metadata] = await file.getMetadata().catch((error) => {
    if (error.code === 404) throw new HttpsError('not-found', 'Chưa tìm thấy ảnh đã tải lên. Vui lòng chọn lại.');
    throw error;
  });
  const size = Number(metadata.size);
  if (metadata.contentType !== 'image/jpeg' || !(size > 4 && size <= 512 * 1024)) {
    throw new HttpsError('invalid-argument', 'Ảnh tải lên không hợp lệ.');
  }
  const [bytes] = await file.download();
  if (
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    throw new HttpsError('invalid-argument', 'Ảnh tải lên không hợp lệ.');
  }
  return bytes;
}

async function publishAvatar(uid, bytes) {
  const file = getStorage().bucket().file(`profile-avatars/${uid}/${randomUUID()}.jpg`);
  await file.save(bytes, { contentType: 'image/jpeg', metadata: { cacheControl: 'private, no-store' } });
  const url = `https://firebasestorage.googleapis.com/v0/b/${file.bucket.name}/o/${encodeURIComponent(file.name)}`;
  return { file, url };
}

async function revokePublishedAvatar(uid, path) {
  const prefix = `profile-avatars/${uid}/`;
  if (typeof path !== 'string' || !path.startsWith(prefix) || !validFileName(path.slice(prefix.length))) return;
  await getStorage()
    .bucket()
    .file(path)
    .setMetadata({
      metadata: { firebaseStorageDownloadTokens: null },
    })
    .catch((error) => console.error('Could not revoke avatar URL:', error.code));
}

exports.publishAdminAvatar = async (actorId, targetId, fileName) => {
  if (!validFileName(fileName)) throw new HttpsError('invalid-argument', 'Ảnh tải lên không hợp lệ.');
  const uploaded = getStorage().bucket().file(`admin-avatar-uploads/${actorId}/${fileName}`);
  const bytes = await avatarBytes(uploaded);
  return { ...(await publishAvatar(targetId, bytes)), sha256: imageHash(bytes) };
};
exports.revokePublishedAvatar = revokePublishedAvatar;

async function approvedStudentPortrait(db, studentId, { requireStoredPhoto = false } = {}) {
  const [profileSnapshot, reviewSnapshot] = await db.getAll(
    db.doc(`users/${studentId}`),
    db.doc(`studentAvatarReviews/${studentId}`),
    {
      fieldMask: [
        'photoURL',
        'studentPhoto.url',
        'studentPhoto.status',
        'studentPhoto.reviewStatus',
        'status',
        'publishedPath',
      ],
    },
  );
  const profile = profileSnapshot.data();
  const review = reviewSnapshot.data();
  if (profile?.studentPhoto?.status !== 'approved') return undefined;

  const directory = `profile-avatars/${studentId}/`;
  const path = review?.publishedPath;
  if (
    !profile.photoURL ||
    profile.studentPhoto.url !== profile.photoURL ||
    (review?.status !== 'approved' && !profile.studentPhoto.reviewStatus) ||
    typeof path !== 'string' ||
    !path.startsWith(directory) ||
    !validFileName(path.slice(directory.length))
  ) {
    if (requireStoredPhoto) throw new HttpsError('failed-precondition', 'Ảnh đã duyệt chưa đồng bộ với hồ sơ.');
    return undefined;
  }
  const bytes = await avatarBytes(getStorage().bucket().file(path));
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
}

exports.approvedStudentPortrait = approvedStudentPortrait;

exports.readReportStudentPortrait = onCall({ enforceAppCheck: true }, async (request) => {
  const { db, uid, user } = await requireAccount(request, ['admin', 'teacher', 'student', 'parent']);
  const lessonId = id(request.data?.lessonId, 'Kỳ báo cáo');
  const studentId = id(request.data?.studentId, 'Học viên');
  const lesson = await reportLesson(db, lessonId, studentId);
  if (!lesson?.classId) throw new HttpsError('not-found', 'Không tìm thấy kỳ báo cáo.');
  const classroom = await reportClass(db, lesson.classId, true);
  const accountRoles = roles(user);
  const staff =
    accountRoles.includes('admin') ||
    (accountRoles.includes('teacher') && (classroom?.teacherId === uid || isMember(classroom?.teacherIds, uid)));
  const ownReport =
    (accountRoles.includes('student') && uid === studentId) ||
    (accountRoles.includes('parent') && user.studentId === studentId);
  if (
    !isMember(classroom?.studentIds, studentId) ||
    (!staff && !(ownReport && lesson.periodicStudentReports?.[studentId]?.isPublished === true))
  ) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền lấy ảnh cho báo cáo này.');
  }
  return { portrait: (await approvedStudentPortrait(db, studentId, { requireStoredPhoto: true })) || null };
});

exports.setStudentAvatar = onCall({ enforceAppCheck: true }, async (request) => {
  const { db, uid, user } = await requireAccount(request, ['student'], { allowIncompleteStudentProfile: true });
  const { fileName, isOwnPhoto } = request.data || {};
  if (!requiresStudentPhoto(user)) throw new HttpsError('permission-denied', 'Hãy đổi ảnh trong Hồ sơ cá nhân.');
  if (!studentPersonalProfileComplete(user))
    throw new HttpsError('failed-precondition', 'Hãy lưu thông tin cá nhân trước khi gửi ảnh.');
  if (isOwnPhoto !== true || !validFileName(fileName)) {
    throw new HttpsError('invalid-argument', 'Hãy tải ảnh lên và xác nhận đây là ảnh của bạn.');
  }
  const sha256 = imageHash(await avatarBytes(candidateFile(uid, fileName)));
  const profileRef = db.doc(`users/${uid}`);
  const reviewRef = db.doc(`studentAvatarReviews/${uid}`);
  return db.runTransaction(async (transaction) => {
    const [profile, existing] = await transaction.getAll(profileRef, reviewRef);
    if (!profile.exists || !requiresStudentPhoto(profile.data()))
      throw new HttpsError('permission-denied', 'Tài khoản không còn cần duyệt ảnh.');
    if (!studentPersonalProfileComplete(profile.data()))
      throw new HttpsError('failed-precondition', 'Hãy lưu thông tin cá nhân trước khi gửi ảnh.');
    const previous = existing.data();
    if (previous?.fileName === fileName) {
      if (previous.status === 'pending') return { status: 'pending' };
      throw new HttpsError('failed-precondition', 'Hãy chọn và tải lên một ảnh mới.');
    }
    if (previous?.status === 'pending' && previous.analysis?.kind !== 'retake')
      throw new HttpsError('failed-precondition', 'Ảnh của bạn đang chờ quản trị viên duyệt.');
    if (previous?.status === 'rejected') {
      const rejectedHash =
        previous.sha256 ||
        (validFileName(previous.fileName)
          ? await avatarBytes(candidateFile(uid, previous.fileName))
              .then(imageHash)
              .catch((error) => {
                if (error.code === 'not-found' || error.code === 'invalid-argument') return null;
                throw error;
              })
          : null);
      if (sha256 === rejectedHash)
        throw new HttpsError('failed-precondition', 'Ảnh này đã bị từ chối. Hãy chọn một ảnh chân dung khác.');
    }
    if (previous?.sha256 === sha256 && previous.status === 'approved')
      throw new HttpsError('failed-precondition','Ảnh này đã được duyệt. Em hãy chọn ảnh khác.');
    if (previous?.sha256 === sha256 && previous.status === 'pending')
      throw new HttpsError('failed-precondition', 'Em hãy chọn ảnh khác hoặc nhờ thầy xem lại.');
    const prior = approvedPhoto(profile.data(), previous);
    const photo = profile.data().studentPhoto;
    const keep = photo?.status === 'approved' && photo.url && photo.url === profile.data().photoURL;
    transaction.set(reviewRef, {
      fileName,
      sha256,
      status: 'pending',
      submittedAt: FieldValue.serverTimestamp(),
      ...(prior ? { previous: prior, publishedPath: prior.publishedPath } : {}),
    });
    transaction.update(
      profileRef,
      keep
        ? { studentPhoto: { ...photo, reviewStatus: 'pending' } }
        : { photoURL: FieldValue.delete(), studentPhoto: { status: 'pending' } },
    );
    record(transaction, db, uid, 'upload', { fileName });
    return { status: 'pending' };
  });
});

exports.reviewStudentAvatar = onCall({ enforceAppCheck: true }, async (request) => {
  const { db, uid } = await requireAccount(request, ['admin']);
  const studentId = id(request.data?.studentId, 'Học viên');
  const { action, fileName: submittedFile } = request.data || {};
  const reason = typeof request.data?.reason === 'string' ? request.data.reason.trim() : '';
  if (
    !['view', 'approve', 'reject'].includes(action) ||
    (action === 'reject' && (!reason || reason.length > 500))
  ) {
    throw new HttpsError('invalid-argument', 'Hãy nhập lý do yêu cầu học viên đổi ảnh (tối đa 500 ký tự).');
  }
  return decide(db, uid, studentId, action, submittedFile, reason);
});

async function decide(db, uid, studentId, action, submittedFile, reason = '', automatic = false) {
  const reviewRef = db.doc(`studentAvatarReviews/${studentId}`);
  const profileRef = db.doc(`users/${studentId}`);
  const review = (await reviewRef.get()).data();
  if (!validFileName(review?.fileName)) throw new HttpsError('not-found', 'Học viên chưa gửi ảnh để duyệt.');
  if (action === 'view') {
    const preview =
      review.status === 'pending' ? await avatarBytes(candidateFile(studentId, review.fileName)) : null;
    return {
      status: review.status,
      analysis: review.analysis || null,
      fileName: review.fileName,
      reason: review.reason || '',
      ...(preview ? { preview: preview.toString('base64') } : {}),
    };
  }
  if (
    submittedFile !== review.fileName ||
    (review.status !== 'pending' && !(review.status === 'approved' && action === 'reject'))
  ) {
    throw new HttpsError('aborted', 'Ảnh đã thay đổi hoặc đã được xử lý. Hãy mở lại để kiểm tra.');
  }

  let publishedFile;
  let photoURL;
  if (action === 'approve') {
    const bytes = await avatarBytes(candidateFile(studentId, review.fileName));
    if (review.sha256 && imageHash(bytes) !== review.sha256) throw new HttpsError('aborted', 'Ảnh đã thay đổi.');
    const published = await publishAvatar(studentId, bytes);
    publishedFile = published.file;
    photoURL = published.url;
  }
  const status = action === 'approve' ? 'approved' : 'rejected';
  try {
    await db.runTransaction(async (transaction) => {
      const [lockedReview, profile] = await transaction.getAll(reviewRef, profileRef);
      if (!profile.exists || !requiresStudentPhoto(profile.data()))
        throw new HttpsError('failed-precondition', 'Tài khoản không còn cần duyệt ảnh.');
      if (lockedReview.data()?.fileName !== review.fileName || lockedReview.data().status !== review.status) {
        throw new HttpsError('aborted', 'Ảnh đã được xử lý. Hãy mở lại để kiểm tra.');
      }
      const current = lockedReview.data();
      if (
        automatic &&
        (current.analysis?.kind !== 'pass' ||
          current.appealed ||
          (await transaction.get(db.doc('profileControl/settings'))).data()?.mode !== 'auto')
      )
        throw new HttpsError('aborted', 'Đã chuyển sang duyệt thủ công.');
      const prior = approvedPhoto(profile.data(), current);
      const photo = profile.data().studentPhoto;
      const keep =
        !photoURL &&
        current.status === 'pending' &&
        photo?.status === 'approved' &&
        photo.url === profile.data().photoURL;
      transaction.update(reviewRef, {
        status,
        reason,
        reviewedBy: uid,
        reviewedAt: FieldValue.serverTimestamp(),
        ...(!keep ? { previous: FieldValue.delete() } : {}),
        ...(publishedFile ? { publishedPath: publishedFile.name } : {}),
      });
      transaction.update(
        profileRef,
        keep
          ? { studentPhoto: { ...photo, reviewStatus: 'rejected' } }
          : {
              photoURL: photoURL || FieldValue.delete(),
              studentPhoto: photoURL ? { status, url: photoURL } : { status },
            },
      );
      record(transaction, db, studentId, automatic ? 'auto' : status, {
        actor: uid,
        reason,
        fileName: review.fileName,
        recommendation: current.analysis?.kind || '',
        previous: keep ? null : prior,
        url: photoURL || '',
      });
    });
  } catch (error) {
    if (publishedFile) await publishedFile.delete({ ignoreNotFound: true }).catch(console.error);
    throw error;
  }
  if (status === 'rejected' && review.status === 'approved')
    await revokePublishedAvatar(studentId, review.publishedPath);
  return { status };
}
exports.decide = decide;

exports.avatarBytes = avatarBytes;
