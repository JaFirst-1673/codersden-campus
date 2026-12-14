/**
 * Certificate Cloud Functions
 * Tự động sinh chứng chỉ khi học sinh hoàn thành học phần hoặc PCAP module
 */

const { initializeApp } = require('firebase-admin/app');
const { getStorage } = require('firebase-admin/storage');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { onDocumentWritten, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { logger } = require("firebase-functions/params");

initializeApp();

const db = getFirestore();
const storage = getStorage();

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

const REQUIRED_ATTENDED_LESSONS = 12;
const REQUIRED_MINITESTS_PASSED = 5;

const CERTIFICATE_TYPE = {
  COURSE: 'course',
  PCAP_MODULE: 'pcap_module',
};

const PCAP_MODULE_NAMES = {
  1: 'Modules and Packages',
  2: 'Exceptions',
  3: 'Strings',
  4: 'Object-Oriented Programming',
  5: 'Miscellaneous',
};

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Tạo mã xác thực duy nhất
 */
function generateCertCode(type) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return type === CERTIFICATE_TYPE.COURSE ? `CERT-C-${result}` : `CERT-P-${result}`;
}

/**
 * Sanitize tên cho path Storage
 */
function sanitizeName(name) {
  return String(name || 'unknown')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Đếm số buổi đã điểm danh
 */
async function countAttendedLessons(studentId, classId, hocPhan) {
  const lessonsSnap = await db.collection('lessons')
    .where('classId', '==', classId)
    .where('hocPhan', '==', hocPhan)
    .where('status', '==', 'completed')
    .get();

  let count = 0;
  lessonsSnap.docs.forEach(doc => {
    const data = doc.data();
    if (data.studentAttendance && data.studentAttendance[studentId] !== undefined) {
      count++;
    }
  });

  return count;
}

/**
 * Kiểm tra hoàn thành PCAP module
 */
function isModuleComplete(moduleProgress, moduleNumber) {
  if (!moduleProgress || !moduleProgress.modules) return false;

  const moduleData = moduleProgress.modules[String(moduleNumber)];
  if (!moduleData) return false;

  // Check practice completion
  const practice = moduleData.practice;
  if (!practice || !practice.questionIds || practice.questionIds.length === 0) {
    return false;
  }

  const allAnswered = practice.questionIds.every(
    qId => practice.answers && practice.answers[qId] !== undefined
  );

  if (!allAnswered) return false;

  // Check minitests
  const minitests = moduleData.minitests || {};
  let passedCount = 0;
  for (let slot = 1; slot <= 10; slot++) {
    if (minitests[String(slot)]?.status === 'passed') {
      passedCount++;
    }
  }

  return passedCount >= REQUIRED_MINITESTS_PASSED;
}

/**
 * Lấy thông tin user
 */
async function getUserInfo(uid) {
  const userDoc = await db.collection('users').doc(uid).get();
  if (!userDoc.exists) return null;
  return { uid: userDoc.id, ...userDoc.data() };
}

/**
 * Lấy thông tin class
 */
async function getClassInfo(classId) {
  const classDoc = await db.collection('classes').doc(classId).get();
  if (!classDoc.exists) return null;

  const classData = classDoc.data();
  let subjectName = 'N/A';

  if (classData.subjectId) {
    const subjectDoc = await db.collection('subjects').doc(classData.subjectId).get();
    if (subjectDoc.exists) {
      subjectName = subjectDoc.data().subjectName || 'N/A';
    }
  }

  return {
    classId: classDoc.id,
    className: classData.className,
    subjectName,
    hocPhan: classData.hocPhan,
  };
}

/**
 * Kiểm tra certificate đã tồn tại chưa
 */
async function certificateExists(studentId, type, classId = null, moduleNumber = null) {
  let q;

  if (type === CERTIFICATE_TYPE.COURSE) {
    q = db.collection('certificates')
      .where('studentId', '==', studentId)
      .where('type', '==', CERTIFICATE_TYPE.COURSE)
      .where('classId', '==', classId);
  } else {
    q = db.collection('certificates')
      .where('studentId', '==', studentId)
      .where('type', '==', CERTIFICATE_TYPE.PCAP_MODULE)
      .where('moduleNumber', '==', moduleNumber);
  }

  const snap = await q.get();
  return !snap.empty;
}

/**
 * Tạo certificate document
 */
async function createCertificate(data) {
  const certCode = generateCertCode(data.type);

  const certificateData = {
    certCode,
    studentId: data.studentId,
    studentName: data.studentName,
    type: data.type,
    classId: data.classId || null,
    courseName: data.courseName || null,
    hocPhan: data.hocPhan || null,
    moduleNumber: data.moduleNumber || null,
    moduleName: data.moduleName || null,
    completedAt: FieldValue.serverTimestamp(),
    issuedAt: FieldValue.serverTimestamp(),
    imageUrl: null, // Sẽ update sau khi render
    qrImageUrl: null,
    status: 'active',
    generatedBy: 'cloud_function',
  };

  await db.collection('certificates').doc(certCode).set(certificateData);

  logger.info(`Certificate created: ${certCode} for student ${data.studentId}`);

  return { ...certificateData, certCode };
}

// ─────────────────────────────────────────────────────────────────────────────
// CLOUD FUNCTION: Theo dõi LESSONS (Course Completion)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Trigger khi có lesson được tạo/cập nhật
 * Kiểm tra nếu buổi đó hoàn thành (status='completed')
 * → đếm số buổi đã điểm danh của từng học sinh
 * → nếu đủ 12 buổi → sinh certificate
 */
exports.checkCourseCompletionOnLessonUpdate = onDocumentUpdated(
  "lessons/{lessonId}",
  async (event) => {
    const lessonId = event.params.lessonId;
    const beforeData = event.data?.before?.data();
    const afterData = event.data?.after?.data();

    // Chỉ xử lý khi lesson chuyển sang status='completed'
    if (afterData?.status !== 'completed') {
      return null;
    }

    // Nếu trạng thái không thay đổi, có thể chỉ là cập nhật attendance
    // Tiếp tục xử lý

    const classId = afterData.classId;
    const hocPhan = afterData.hocPhan;
    const studentAttendance = afterData.studentAttendance || {};

    logger.info(`Checking course completion for lesson ${lessonId}, class ${classId}, hocPhan ${hocPhan}`);

    // Lấy thông tin class
    const classInfo = await getClassInfo(classId);
    if (!classInfo) {
      logger.error(`Class not found: ${classId}`);
      return null;
    }

    // Lấy danh sách studentIds từ class
    const studentIds = classInfo.studentIds || [];

    // Với mỗi học sinh trong lớp
    const promises = studentIds.map(async (studentId) => {
      try {
        // Kiểm tra đã có certificate chưa
        const exists = await certificateExists(studentId, CERTIFICATE_TYPE.COURSE, classId);
        if (exists) {
          logger.info(`Certificate already exists for student ${studentId}, class ${classId}`);
          return null;
        }

        // Đếm số buổi đã điểm danh
        const attendedCount = await countAttendedLessons(studentId, classId, hocPhan);

        // Nếu đủ 12 buổi
        if (attendedCount >= REQUIRED_ATTENDED_LESSONS) {
          // Lấy thông tin học sinh
          const studentInfo = await getUserInfo(studentId);
          if (!studentInfo) {
            logger.error(`Student not found: ${studentId}`);
            return null;
          }

          // Tạo certificate
          await createCertificate({
            type: CERTIFICATE_TYPE.COURSE,
            studentId,
            studentName: studentInfo.displayName,
            classId,
            courseName: classInfo.subjectName,
            hocPhan,
          });

          logger.info(`Course certificate created for ${studentInfo.displayName} in ${classInfo.className}`);
        }
      } catch (error) {
        logger.error(`Error processing student ${studentId}:`, error);
      }
    });

    await Promise.all(promises);

    return null;
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// CLOUD FUNCTION: Theo dõi PCAP_PROGRESS (Module Completion)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Trigger khi pcap_progress được cập nhật
 * Kiểm tra các modules đã hoàn thành
 * → sinh certificate cho từng module mới hoàn thành
 */
exports.checkPCAPCompletionOnProgressUpdate = onDocumentUpdated(
  "pcap_progress/{userId}",
  async (event) => {
    const userId = event.params.userId;
    const beforeData = event.data?.before?.data();
    const afterData = event.data?.after?.data();

    if (!afterData || !afterData.modules) {
      return null;
    }

    logger.info(`Checking PCAP completion for user ${userId}`);

    // Lấy thông tin học sinh
    const studentInfo = await getUserInfo(userId);
    if (!studentInfo) {
      logger.error(`User not found: ${userId}`);
      return null;
    }

    // Kiểm tra từng module
    for (let moduleNum = 1; moduleNum <= 5; moduleNum++) {
      try {
        // Kiểm tra đã có certificate chưa
        const exists = await certificateExists(userId, CERTIFICATE_TYPE.PCAP_MODULE, null, moduleNum);
        if (exists) {
          continue; // Đã có, bỏ qua
        }

        // Kiểm tra module đã hoàn thành chưa
        const isComplete = isModuleComplete(afterData, moduleNum);

        if (isComplete) {
          // Kiểm tra xem trước đó đã complete chưa (tránh trigger nhiều lần)
          const wasComplete = beforeData ? isModuleComplete(beforeData, moduleNum) : false;

          if (!wasComplete) {
            // Module mới hoàn thành → tạo certificate
            await createCertificate({
              type: CERTIFICATE_TYPE.PCAP_MODULE,
              studentId: userId,
              studentName: studentInfo.displayName,
              moduleNumber: moduleNum,
              moduleName: PCAP_MODULE_NAMES[moduleNum],
            });

            logger.info(`PCAP Module ${moduleNum} certificate created for ${studentInfo.displayName}`);
          }
        }
      } catch (error) {
        logger.error(`Error processing PCAP module ${moduleNum} for user ${userId}:`, error);
      }
    }

    return null;
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// HTTPS FUNCTION: Tạo certificate thủ công (Admin)
// ─────────────────────────────────────────────────────────────────────────────

const { onCall } = require("firebase-functions/v2/https");

exports.createCertificateManually = onCall(async (request) => {
  const { studentId, type, classId, moduleNumber } = request.data;

  // Verify admin role
  const callerUid = request.auth?.uid;
  if (!callerUid) {
    throw new Error("Unauthorized");
  }

  // Check if user is admin
  const adminDoc = await db.collection('users').doc(callerUid).get();
  const userRole = adminDoc.data()?.role;
  if (userRole !== 'admin') {
    throw new Error("Only admins can create certificates manually");
  }

  // Validate input
  if (!studentId || !type) {
    throw new Error("Missing required fields");
  }

  if (type === CERTIFICATE_TYPE.COURSE && !classId) {
    throw new Error("classId required for course certificate");
  }

  if (type === CERTIFICATE_TYPE.PCAP_MODULE && !moduleNumber) {
    throw new Error("moduleNumber required for PCAP certificate");
  }

  // Get student info
  const studentInfo = await getUserInfo(studentId);
  if (!studentInfo) {
    throw new Error("Student not found");
  }

  // Check if already exists
  const exists = await certificateExists(studentId, type, classId, moduleNumber);
  if (exists) {
    throw new Error("Certificate already exists");
  }

  let certificateData = {
    type,
    studentId,
    studentName: studentInfo.displayName,
  };

  if (type === CERTIFICATE_TYPE.COURSE) {
    const classInfo = await getClassInfo(classId);
    if (!classInfo) {
      throw new Error("Class not found");
    }
    certificateData.classId = classId;
    certificateData.courseName = classInfo.subjectName;
    certificateData.hocPhan = classInfo.hocPhan;
  } else {
    certificateData.moduleNumber = moduleNumber;
    certificateData.moduleName = PCAP_MODULE_NAMES[moduleNumber];
  }

  const result = await createCertificate(certificateData);

  return { success: true, certificate: result };
});

// ─────────────────────────────────────────────────────────────────────────────
// HTTPS FUNCTION: Revoke certificate
// ─────────────────────────────────────────────────────────────────────────────

exports.revokeCertificate = onCall(async (request) => {
  const { certCode } = request.data;

  // Verify admin role
  const callerUid = request.auth?.uid;
  if (!callerUid) {
    throw new Error("Unauthorized");
  }

  const adminDoc = await db.collection('users').doc(callerUid).get();
  const userRole = adminDoc.data()?.role;
  if (userRole !== 'admin') {
    throw new Error("Only admins can revoke certificates");
  }

  if (!certCode) {
    throw new Error("certCode is required");
  }

  await db.collection('certificates').doc(certCode).update({
    status: 'revoked',
    revokedAt: FieldValue.serverTimestamp(),
    revokedBy: callerUid,
  });

  logger.info(`Certificate ${certCode} revoked by ${callerUid}`);

  return { success: true };
});

// ─────────────────────────────────────────────────────────────────────────────
// HTTPS FUNCTION: Lấy certificates của 1 student
// ─────────────────────────────────────────────────────────────────────────────

exports.getStudentCertificates = onCall(async (request) => {
  const { studentId } = request.data;

  const callerUid = request.auth?.uid;
  if (!callerUid) {
    throw new Error("Unauthorized");
  }

  // Student chỉ xem được certificate của chính mình
  // Admin/Giáo viên xem được của ai cũng được
  const adminDoc = await db.collection('users').doc(callerUid).get();
  const userRole = adminDoc.data()?.role;

  if (userRole !== 'admin' && userRole !== 'teacher' && callerUid !== studentId) {
    throw new Error("Unauthorized to view this student's certificates");
  }

  const snap = await db.collection('certificates')
    .where('studentId', '==', studentId)
    .orderBy('issuedAt', 'desc')
    .get();

  const certificates = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

  return { success: true, certificates };
});
