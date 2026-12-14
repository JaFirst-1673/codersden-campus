const { campusPasswordLink } = require('./campusPasswordLink');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldPath, FieldValue, getFirestore } = require('firebase-admin/firestore');
const { isDateOnly, studentPauseDate } = require('./studentPause');
const nodemailer = require("nodemailer");
const { renderAccountMail } = require('./accountMail');
const { resetManagedPassword } = require("./managedPasswordReset");
const { requireAccount, requiresStudentPhoto } = require("./access");
const { normalizeNotificationEmail } = require('./notificationEmail');
const { adminUpdateAccountProfile, validateStudentEnrollmentProfile } = require('./adminAccountProfile');

const { recoveryAddress } = require('./passwordState');

initializeApp();
exports.deviceMail = require('./deviceMail').deviceMail;
exports.recoverPasswordChanges = require('./passwordSync').recoverPasswordChanges;
exports.changeProfilePassword = require('./requiredPasswordChange').changeProfilePassword;
exports.completeCampusPassword = require('./passwordCompletion').completeCampusPassword;
exports.studentDeviceAccess = require("./studentDevices").studentDeviceAccess;

exports.listStudentCertificates = require('./studentCertificates').listStudentCertificates;
exports.setAccountAccess = require('./accountAccessManagement').setAccountAccess;
exports.changeRequiredPassword = require('./requiredPasswordChange').changeRequiredPassword;

exports.classInAccount = require('./classInAccount').classInAccount;
exports.setStudentAvatar = require('./studentAvatar').setStudentAvatar;
exports.reviewStudentAvatar = require('./studentAvatar').reviewStudentAvatar;
exports.signLearnerReport = require('./reportSignature').signLearnerReport;
exports.readReportStudentPortrait = require('./studentAvatar').readReportStudentPortrait;
exports.saveStudentPersonalProfile = require('./studentPersonalProfile').saveStudentPersonalProfile;
exports.coordinatorWorkspace = require('./coordinatorWorkspace').coordinatorWorkspace;
exports.adminUpdateAccountProfile = adminUpdateAccountProfile;
exports.deleteManagedAccount = require('./deleteManagedAccount').deleteManagedAccount;
exports.readClassTeacherAvatars = require('./classAvatars').readClassTeacherAvatars;
exports.readCapstoneTeamProfiles = require('./capstoneTeamProfiles').readCapstoneTeamProfiles;
exports.syncStaffDirectory = require('./staffDirectory').syncStaffDirectory;

// Import secrets from centralized secrets.js
const { gmailUser, gmailAppPassword } = require("./secrets.js");
const { sendAccountWelcome, readWelcomeCredentials } = require('./accountWelcome');
exports.readWelcomeCredentials = readWelcomeCredentials;

exports.createManagedAccount = onCall({ enforceAppCheck: true, secrets: [gmailUser, gmailAppPassword] }, async request => {
  const { db } = await requireAccount(request, ['admin']);
  const {
    email: requestedEmail, personalEmail, displayName, roles, password, coordinatorClassIds = [],
    studentProfile = {}, studentClassId = '', studentClassName = '', studentEnrollmentDate, sendWelcomeEmail = false,
  } = request.data || {};
  const email = normalizeNotificationEmail(personalEmail).toLowerCase();
  if (!email) throw new HttpsError('invalid-argument', 'Hãy nhập email cá nhân hợp lệ để đăng nhập.');
  if (requestedEmail !== undefined && normalizeNotificationEmail(requestedEmail).toLowerCase() !== email) {
    throw new HttpsError('invalid-argument', 'Tài khoản mới đăng nhập bằng email cá nhân. Hãy tải lại trang để tạo tài khoản.');
  }
  const allowedRoles = ['admin', 'teacher', 'coordinator', 'student', 'parent'];
  if (typeof displayName !== 'string' || !displayName.trim() || displayName.length > 160 ||
    typeof password !== 'string' || password.length < 10 || password.length > 128 ||
    !Array.isArray(roles) || !roles.length || roles.some(role => !allowedRoles.includes(role))) {
    throw new HttpsError('invalid-argument', 'Thông tin tài khoản hoặc vai trò không hợp lệ.');
  }
  if (typeof sendWelcomeEmail !== 'boolean' || (sendWelcomeEmail && roles.some(role => !['student', 'parent'].includes(role)))) {
    throw new HttpsError('invalid-argument', 'Email chào mừng khi nhập Excel chỉ dành cho Học sinh và Phụ huynh.');
  }
  if (!Array.isArray(coordinatorClassIds) || coordinatorClassIds.length > 200 ||
    coordinatorClassIds.some(key => typeof key !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(key)) ||
    (coordinatorClassIds.length && !roles.includes('coordinator'))) {
    throw new HttpsError('invalid-argument', 'Lớp phân công không hợp lệ.');
  }
  const classIds = [...new Set(coordinatorClassIds)];
  if (classIds.length && (await db.getAll(...classIds.map(key => db.doc(`classes/${key}`)))).some(row => !row.exists)) {
    throw new HttpsError('invalid-argument', 'Có lớp phân công không còn tồn tại.');
  }
  const profile = validateStudentEnrollmentProfile(studentProfile);
  const hasProfile = Object.values(profile).some(Boolean);
  if (typeof studentClassId !== 'string' || (studentClassId && !/^[A-Za-z0-9_-]{1,160}$/.test(studentClassId)) ||
    typeof studentClassName !== 'string' || (studentClassName && !studentClassId) ||
    ((hasProfile || studentClassId) && !roles.includes('student'))) {
    throw new HttpsError('invalid-argument', 'Hồ sơ học sinh và lớp học cần vai trò Học sinh.');
  }
  const studentClassRef = studentClassId ? db.collection('classes').doc(studentClassId) : null;
  if (studentEnrollmentDate !== undefined && (!studentClassRef || !isDateOnly(studentEnrollmentDate))) {
    throw new HttpsError('invalid-argument', 'Ngày bắt đầu học không hợp lệ.');
  }
  const enrollmentDate = studentEnrollmentDate ?? studentPauseDate(Date.now());
  let account;
  try {
    account = await getAuth().createUser({ email, displayName: displayName.trim(),
      password: sendWelcomeEmail ? require('node:crypto').randomBytes(32).toString('base64url') : password });
    const accountData = {
      email, personalEmail: email, displayName: displayName.trim(), roles: [...new Set(roles)],
      status: 'active', forcePasswordChange: !sendWelcomeEmail,
      ...(roles.includes('coordinator') ? { coordinatorClassIds: classIds } : {}),
    };
    await db.runTransaction(async transaction => {
      if (studentClassRef) {
        const classroom = await transaction.get(studentClassRef);
        const currentName = classroom.data()?.className || classroom.data()?.name || '';
        if (!classroom.exists || (studentClassName && currentName.trim().normalize('NFC') !== studentClassName)) {
          throw new HttpsError('failed-precondition', 'Lớp học đã đổi tên hoặc không còn tồn tại. Hãy kiểm tra lại tên lớp.');
        }
        transaction.update(studentClassRef,
          'studentIds', FieldValue.arrayUnion(account.uid),
          new FieldPath('studentEnrollmentDates', account.uid), enrollmentDate,
          'updatedAt', FieldValue.serverTimestamp());
      }
      transaction.create(db.collection('users').doc(account.uid), accountData);
      if (hasProfile) {
        transaction.create(db.collection('studentPersonalProfiles').doc(account.uid), {
          ...profile, updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (account) await getAuth().deleteUser(account.uid).catch(() => console.error('Could not roll back account creation.'));
    if (error instanceof HttpsError) throw error;
    if (error.code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'Email đăng nhập đã được sử dụng.');
    throw new HttpsError('internal', 'Chưa tạo được tài khoản. Vui lòng thử lại.');
  }
  // A mail failure must not undo an already committed account or its enrollment.
  let welcomeEmailSent = null;
  if (sendWelcomeEmail) {
    try {
      const resetLink = campusPasswordLink(await getAuth().generatePasswordResetLink(email));
      const current = await getAuth().getUser(account.uid);
      if (current.disabled || current.email !== email) throw new Error('Account changed');
      welcomeEmailSent = await sendAccountWelcome({ email, resetLink, displayName: displayName.trim(),
        student: requiresStudentPhoto({ roles }), profile, studentClassName });
    } catch {
      welcomeEmailSent = false;
    }
  }
  return { uid: account.uid, email, welcomeEmailSent };
});

// ─────────────────────────────────────────────────────────────────────────
// ĐỔI MẬT KHẨU (Admin thao tác trực tiếp cho 1 user bất kỳ)
// ─────────────────────────────────────────────────────────────────────────
exports.adminResetPassword = onCall({ enforceAppCheck: true, secrets: [gmailUser, gmailAppPassword] }, async request => {
  const { db } = await requireAccount(request, ['admin']);
  const { uid, newPassword } = request.data || {};
  if (typeof uid !== 'string' || !uid || uid.includes('/') ||
    (newPassword !== undefined && (typeof newPassword !== 'string' || newPassword.length < 10))) {
    throw new HttpsError('invalid-argument', 'Tài khoản hoặc mật khẩu mới không hợp lệ.');
  }
  return resetManagedPassword({
    db, ref: db.collection('users').doc(uid), newPassword,
    authorize: (_, account) => {
      if (!account) throw new HttpsError('not-found', 'Không tìm thấy tài khoản.');
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────
// ĐỔI EMAIL ĐĂNG NHẬP (Admin thao tác trực tiếp cho 1 user bất kỳ)
// ─────────────────────────────────────────────────────────────────────────
exports.adminUpdateUserEmail = onCall({ enforceAppCheck: true }, async (request) => {
  await requireAccount(request, ['admin']);
  const { uid, newEmail } = request.data || {};
  if (typeof uid !== 'string' || !uid || typeof newEmail !== 'string' || !newEmail.includes('@')) {
    throw new HttpsError('invalid-argument', 'Tài khoản hoặc email mới không hợp lệ.');
  }

  try {
    await getAuth().updateUser(uid, { email: newEmail });
    return { success: true };
  } catch (error) {
    throw new HttpsError("internal", error.message);
  }
});

// ─────────────────────────────────────────────────────────────────────────
// QUÊN MẬT KHẨU — gửi link đặt lại tới Email CÁ NHÂN (không phải email đăng nhập)
//
// Học sinh nhập email đăng nhập. Hàm này tìm tài khoản theo địa chỉ đó,
// lấy ra "Email cá nhân" thật đã lưu ở Firestore (field personalEmail), tạo
// link đặt lại mật khẩu, rồi TỰ GỬI email luôn từ Cloud Function bằng
// Nodemailer + Gmail SMTP — không cần dịch vụ email bên thứ 3 nào khác
// (EmailJS, SendGrid...), chỉ cần 1 tài khoản Gmail dùng làm "hòm thư gửi đi".
//
// [CẦN CẤU HÌNH] Chạy 2 lệnh sau (đổi giá trị thật vào) TRƯỚC KHI deploy:
//   firebase functions:secrets:set GMAIL_USER
//   firebase functions:secrets:set GMAIL_APP_PASSWORD
// GMAIL_APP_PASSWORD là "Mật khẩu ứng dụng" (App Password) tạo tại
// https://myaccount.google.com/apppasswords — KHÔNG dùng mật khẩu Gmail thật.
// Secrets được khai báo ở đầu file
// ─────────────────────────────────────────────────────────────────────────

exports.sendPasswordResetToPersonalEmail = onCall(
  { enforceAppCheck: true, secrets: [gmailUser, gmailAppPassword] },
  async (request) => {
    const loginEmail = typeof request.data?.loginEmail === 'string' ? request.data.loginEmail.trim().toLowerCase() : '';

    if (loginEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginEmail)) {
      throw new HttpsError("invalid-argument", "Email đăng nhập không hợp lệ.");
    }

    try {
      const userRecord = await getAuth().getUserByEmail(loginEmail);
      const db = getFirestore();
      const profile = db.collection('users').doc(userRecord.uid);
      const account = await db.runTransaction(async transaction => {
        const data = (await transaction.get(profile)).data();
        const now = Date.now();
        const address = recoveryAddress(data, userRecord, loginEmail);
        if (!address || now - (data.passwordResetRequestedAt || 0) < 300000) return null;
        transaction.update(profile, { passwordResetRequestedAt: now });
        return { personalEmail: address, displayName: data.displayName, requestedAt: now };
      });
      if (!account) return { success: true };
      const { personalEmail } = account;
      const resetLink = campusPasswordLink(await getAuth().generatePasswordResetLink(loginEmail));
      const [snapshot, login] = await Promise.all([profile.get(), getAuth().getUser(userRecord.uid)]);
      const current = snapshot.data();
      if (current?.passwordResetRequestedAt !== account.requestedAt ||
          recoveryAddress(current, login, loginEmail) !== personalEmail) return { success: true };
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: gmailUser.value().trim(), pass: gmailAppPassword.value().replace(/\s/g, '') },
      });
      await transporter.sendMail({
        from: { name: 'Coder’s Den Campus', address: gmailUser.value().trim() },
        to: personalEmail,
        ...renderAccountMail({
          subject: 'Đặt lại mật khẩu Coder’s Den Campus',
          title: 'Đặt lại mật khẩu',
          name: account.displayName || 'bạn',
          intro: 'Campus đã nhận yêu cầu đặt lại mật khẩu cho tài khoản của bạn.',
          credentials: [['Email đăng nhập', loginEmail]],
          actions: [{ label: 'Đặt mật khẩu mới', href: resetLink }],
          footer: 'Nếu bạn không yêu cầu đặt lại mật khẩu, bạn có thể bỏ qua email này.',
        }),
      });

      return { success: true };
    } catch (error) {
      if (error.code !== 'auth/user-not-found') console.warn('Password recovery request could not be completed.');
      return { success: true };
    }
  }
);

// Education mail and weekly progress use the current callable workflows.
// The archived certificate/capstone/risk modules are not deployment entry points.
exports.educationMail = require('./educationMail').educationMail;
exports.weeklyProgress = require('./weeklyProgress').weeklyProgress;
// Notes are private to the authenticated account; never accept a client-supplied UID.
exports.pdfPageNotes = onCall(async (request) => {
  await requireAccount(request);
  const { materialId, page, action, html } = request.data || {};
  if (typeof materialId !== 'string' || !materialId || materialId.length > 256 || materialId.includes('/') ||
      !Number.isInteger(page) || page < 1 || page > 500 || !['read', 'save'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Thông tin trang không hợp lệ.');
  }
  const note = getFirestore().collection('private_pdf_notes').doc(request.auth.uid)
    .collection('materials').doc(materialId).collection('pages').doc(String(page));
  if (action === 'read') {
    const snapshot = await note.get();
    return { html: snapshot.exists ? snapshot.data().html : null };
  }
  if (typeof html !== 'string' || Buffer.byteLength(html, 'utf8') > 100000) {
    throw new HttpsError('invalid-argument', 'Ghi chú quá dài (tối đa 100KB).');
  }
  await note.set({ html, updatedAt: FieldValue.serverTimestamp() });
  return { saved: true };
});

// Evidence, reviews, private reminders and monitoring reports (authorized server API).
exports.examMonitoring = require('./proctoring').examMonitoring;

exports.educationAssistant = require("./educationAssistant").educationAssistant;
const examAccess = require('./examAccess');
exports.syncLearnerExam = examAccess.syncLearnerExam;
exports.readExamPaper = examAccess.readExamPaper;
exports.listParentExamResults = examAccess.listParentExamResults;
exports.listStudentExamResults = examAccess.listStudentExamResults;
exports.learningActivity = require('./learningActivity').learningActivity;
exports.submissionFileAccess = require('./submissionFiles').submissionFileAccess;
exports.authorizeProtectedSubmissionUpload = require('./protectedSubmissionUpload').authorizeProtectedSubmissionUpload;
const { syncMediaReferences } = require('./paperMediaIndex');
exports.syncExamMediaReferences = syncMediaReferences('exams');
exports.syncAssignmentMediaReferences = syncMediaReferences('assignments');
exports.syncCapstoneMediaReferences = syncMediaReferences('capstone_projects');
exports.syncLearningMaterialMediaReferences = syncMediaReferences('learning_materials');
exports.syncQuestionMediaReferences = syncMediaReferences('question_bank');
exports.syncExamDraftMediaReferences = syncMediaReferences('examAuthorDrafts');
exports.authorizeAssignmentUpload = require('./assignmentUpload').authorizeAssignmentUpload;
exports.listLearnerCapstoneSubmissions = require('./capstoneLearner').listLearnerCapstoneSubmissions;
exports.submitLearnerCapstone = require('./capstoneSubmit').submitLearnerCapstone;
exports.paperMedia = require('./paperMedia').paperMedia;
const examReports = require('./examReports');
exports.manageExamReport = examReports.manageExamReport;
exports.readExamReport = examReports.readExamReport;
exports.readParentExamReport = examReports.readParentExamReport;
exports.autoGradeAssignment = require('./assignmentGrading').autoGradeAssignment;
exports.autoGradeExamCode = require('./examCodeGrading').autoGradeExamCode;
const assignmentAccess = require('./assignmentAccess');
exports.syncLearnerAssignment = assignmentAccess.syncLearnerAssignment;
exports.readAssignmentPaper = assignmentAccess.readAssignmentPaper;
exports.returnAssignmentSubmission = assignmentAccess.returnAssignmentSubmission;
const publicAccess = require('./publicAccess');
exports.readReportBreakdown = require('./reportBreakdown').readReportBreakdown;
exports.readSharedReport = publicAccess.readSharedReport;
exports.readPublicPortfolio = publicAccess.readPublicPortfolio;
exports.verifyCertificate = publicAccess.verifyCertificate;
exports.publicProjectVoting = publicAccess.publicProjectVoting;
exports.notifySupportTeam = require('./supportNotifications').notifySupportTeam;
exports.recordLowExamScoreWarning = require('./examSupportWarnings').recordLowExamScoreWarning;
exports.recordStudentPauseWarnings = require('./studentPauseWarnings').recordStudentPauseWarnings;
exports.recordAttendanceWarning = require('./attendanceSupportWarnings').recordAttendanceWarning;
exports.submitSupportResponse = require('./supportResponse').submitSupportResponse;
const learnerNotifications = require('./learnerNotifications');
exports.notifyLearnerAssignmentCreated = learnerNotifications.notifyLearnerAssignmentCreated;
exports.notifyLearnerAssignmentGraded = learnerNotifications.notifyLearnerAssignmentGraded;
exports.notifyLearnerAssignmentReturned = learnerNotifications.notifyLearnerAssignmentReturned;
exports.notifyLearnerExamCreated = learnerNotifications.notifyLearnerExamCreated;
exports.notifyLearnerExamPublished = learnerNotifications.notifyLearnerExamPublished;
const lessonAccess = require('./lessonAccess');
exports.syncLearnerLesson = lessonAccess.syncLearnerLesson;
exports.syncLearnerRoster = lessonAccess.syncLearnerRoster;
exports.pcapLearnerView = require('./pcapLearner').pcapLearnerView;

exports.databaseConsole = require('./databaseConsole').databaseConsole;

const { onObjectFinalized } = require('firebase-functions/v2/storage');
const { onNewFile } = require('./archivePolicy');
exports.protectCampusUpload = onObjectFinalized({ region: 'us-east1', maxInstances: 3 }, event =>
  onNewFile(require('firebase-admin/storage').getStorage().bucket(), event.data));

exports.readProfileImage = require('./profileImageAccess').readProfileImage;
exports.profileDesk = require('./profileDesk').profileDesk;
exports.expireProfileEvents = require('./profileDesk').expireProfileEvents;
exports.processProfileEvent = require('./profileDesk').processProfileEvent;
exports.certificateDesk = require('./awardDesk').certificateDesk;
exports.awardMail = require('./awardMail').awardMail;
