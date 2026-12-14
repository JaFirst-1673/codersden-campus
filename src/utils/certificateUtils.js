/**
 * Certificate Utilities
 * Cung cấp helper functions cho tính năng chứng chỉ
 */

import { db, storage } from '../firebaseConfig';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';

// ─────────────────────────────────────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────────────────────────────────────

export const CERTIFICATE_TYPE = {
  COURSE: 'course',
  PCAP_MODULE: 'pcap_module',
};

export const CERTIFICATE_STATUS = {
  ACTIVE: 'active',
  REVOKED: 'revoked',
};

export const PCAP_MODULE_NAMES = {
  1: 'Modules and Packages',
  2: 'Exceptions',
  3: 'Strings',
  4: 'Object-Oriented Programming',
  5: 'Miscellaneous',
};

// Số buổi tối thiểu để hoàn thành học phần
export const REQUIRED_ATTENDED_LESSONS = 12;

// Số mini-test cần pass để hoàn thành 1 PCAP module
export const REQUIRED_MINITESTS_PASSED = 5;

// ─────────────────────────────────────────────────────────────────────────────
// SHORT ID GENERATOR (Fallback nếu chưa có shortId.js)
// ─────────────────────────────────────────────────────────────────────────────

function generateShortId(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// CERTIFICATE CODE GENERATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Tạo mã xác thực duy nhất cho chứng chỉ
 * Format: CERT-{TYPE}-{CODE}
 * Ví dụ: CERT-C-ABC123XYZ hoặc CERT-P-DEF456UVW
 */
export function generateCertCode(type = CERTIFICATE_TYPE.COURSE) {
  const prefix = type === CERTIFICATE_TYPE.COURSE ? 'CERT-C' : 'CERT-P';
  const shortCode = generateShortId(10);
  return `${prefix}-${shortCode}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// ATTENDANCE CHECK (Học phần hoàn thành)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Đếm số buổi đã được điểm danh của học sinh trong 1 học phần
 * Buổi có attendance = present/absent/late/with_permission đều tính
 */
export async function countAttendedLessons(studentId, classId, hocPhan) {
  try {
    const lessonsQuery = query(
      collection(db, 'lessons'),
      where('classId', '==', classId),
      where('hocPhan', '==', hocPhan),
      where('status', '==', 'completed')
    );

    const lessonsSnap = await getDocs(lessonsQuery);
    let attendedCount = 0;

    lessonsSnap.docs.forEach(lessonDoc => {
      const lessonData = lessonDoc.data();
      // Nếu học sinh có attendance trong buổi học này = đã được điểm danh
      if (lessonData.studentAttendance?.[studentId] !== undefined) {
        attendedCount++;
      }
    });

    return attendedCount;
  } catch (error) {
    console.error('Error counting attended lessons:', error);
    return 0;
  }
}

/**
 * Kiểm tra xem học sinh có đủ điều kiện nhận chứng chỉ học phần không
 */
export async function checkCourseCompletionEligibility(studentId, classId, hocPhan) {
  const attendedCount = await countAttendedLessons(studentId, classId, hocPhan);
  return attendedCount >= REQUIRED_ATTENDED_LESSONS;
}

// ─────────────────────────────────────────────────────────────────────────────
// PCAP MODULE COMPLETION CHECK
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Kiểm tra 1 module PCAP đã hoàn thành chưa
 * Điều kiện:
 * 1. Tất cả practice questions đã được trả lời
 * 2. Pass >= 5/10 mini-tests
 */
export function isModuleComplete(moduleProgress, moduleNumber) {
  if (!moduleProgress || !moduleProgress.modules) return false;

  const moduleData = moduleProgress.modules[String(moduleNumber)];
  if (!moduleData) return false;

  // 1. Check practice completion - tất cả câu hỏi đã được trả lời
  const practice = moduleData.practice;
  if (!practice || !practice.questionIds || practice.questionIds.length === 0) {
    return false;
  }

  const allQuestionsAnswered = practice.questionIds.every(
    qId => practice.answers && practice.answers[qId] !== undefined
  );

  if (!allQuestionsAnswered) return false;

  // 2. Check mini-tests - pass >= 5/10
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
 * Lấy danh sách modules đã hoàn thành của 1 user
 */
export function getCompletedModules(pcapProgress) {
  if (!pcapProgress || !pcapProgress.modules) return [];

  const completed = [];
  for (let moduleNum = 1; moduleNum <= 5; moduleNum++) {
    if (isModuleComplete(pcapProgress, moduleNum)) {
      completed.push(moduleNum);
    }
  }
  return completed;
}

// ─────────────────────────────────────────────────────────────────────────────
// CERTIFICATE EXISTENCE CHECK
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Kiểm tra xem học sinh đã có chứng chỉ cho học phần/module này chưa
 */
export async function checkCertificateExists(studentId, type, classId = null, moduleNumber = null) {
  try {
    let q;

    if (type === CERTIFICATE_TYPE.COURSE) {
      q = query(
        collection(db, 'certificates'),
        where('studentId', '==', studentId),
        where('type', '==', CERTIFICATE_TYPE.COURSE),
        where('classId', '==', classId)
      );
    } else {
      q = query(
        collection(db, 'certificates'),
        where('studentId', '==', studentId),
        where('type', '==', CERTIFICATE_TYPE.PCAP_MODULE),
        where('moduleNumber', '==', moduleNumber)
      );
    }

    const snap = await getDocs(q);
    return !snap.empty;
  } catch (error) {
    console.error('Error checking certificate existence:', error);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// STORAGE HELPERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Tạo đường dẫn storage cho certificate image
 * Format: certificates/{studentName}/{certCode}.png
 */
export function getCertificateStoragePath(studentName, certCode) {
  // Sanitize studentName để tránh ký tự đặc biệt trong path
  const sanitizedName = String(studentName || 'unknown')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  return `certificates/${sanitizedName}/${certCode}.png`;
}

/**
 * Upload certificate image lên Firebase Storage
 */
export async function uploadCertificateImage(studentName, certCode, imageBlob) {
  const path = getCertificateStoragePath(studentName, certCode);
  const storageRef = ref(storage, path);

  await uploadBytes(storageRef, imageBlob, {
    contentType: 'image/png',
    customMetadata: {
      certCode,
      uploadedAt: new Date().toISOString(),
    },
  });

  return getDownloadURL(storageRef);
}

// ─────────────────────────────────────────────────────────────────────────────
// CLASS INFO HELPERS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lấy thông tin class từ classId
 */
export async function getClassInfo(classId) {
  try {
    const classDoc = await getDoc(doc(db, 'classes', classId));
    if (!classDoc.exists()) return null;

    const classData = classDoc.data();

    // Lấy subjectName
    let subjectName = 'N/A';
    if (classData.subjectId) {
      const subjectDoc = await getDoc(doc(db, 'subjects', classData.subjectId));
      if (subjectDoc.exists()) {
        subjectName = subjectDoc.data().subjectName || 'N/A';
      }
    }

    return {
      classId: classDoc.id,
      className: classData.className,
      subjectName,
      hocPhan: classData.hocPhan,
    };
  } catch (error) {
    console.error('Error getting class info:', error);
    return null;
  }
}

/**
 * Lấy thông tin học sinh từ userId
 */
export async function getStudentInfo(userId, allUsers = null) {
  // Nếu có allUsers từ context, tìm trong đó trước
  if (allUsers) {
    const student = allUsers.find(u => u.key === userId);
    if (student) {
      return {
        userId: student.key,
        displayName: student.displayName,
        email: student.email,
        photoURL: student.photoURL,
      };
    }
  }

  // Fallback: query từ Firestore
  try {
    const userDoc = await getDoc(doc(db, 'users', userId));
    if (!userDoc.exists()) return null;

    const userData = userDoc.data();
    return {
      userId: userDoc.id,
      displayName: userData.displayName,
      email: userData.email,
      photoURL: userData.photoURL,
    };
  } catch (error) {
    console.error('Error getting student info:', error);
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DATE FORMATTING
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Format ngày hoàn thành cho hiển thị
 */
export function formatCompletionDate(timestamp) {
  if (!timestamp) return '';

  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Format ngày ISO cho certificate
 */
export function formatISODate(timestamp) {
  if (!timestamp) return '';

  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toISOString().split('T')[0];
}

// ─────────────────────────────────────────────────────────────────────────────
// CERTIFICATE DATA PREPARATION
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Chuẩn bị data cho CertificatePDFDocument
 */
export function prepareCertificateData(certificate, studentInfo, classInfo = null, additionalData = {}) {
  return {
    certCode: certificate.certCode,
    studentName: studentInfo.displayName || certificate.studentName,
    studentEmail: studentInfo.email || '',
    // Course certificate
    courseName: classInfo?.subjectName || certificate.courseName || '',
    className: classInfo?.className || '',
    hocPhan: classInfo?.hocPhan || certificate.hocPhan || '',
    // hoặc PCAP module
    moduleNumber: certificate.moduleNumber || null,
    moduleName: certificate.moduleName || PCAP_MODULE_NAMES[certificate.moduleNumber] || '',
    // Dates
    completedAt: certificate.completedAt,
    issuedAt: certificate.issuedAt || new Date(),
    // Verification URL
    verifyUrl: `${window.location.origin}/p/cert/${certificate.certCode}`,
    // Status
    status: certificate.status || CERTIFICATE_STATUS.ACTIVE,
    ...additionalData,
  };
}
