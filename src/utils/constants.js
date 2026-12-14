/**
 * constants.js
 * Centralized application constants
 * Consolidated from scattered constants across the codebase
 */

// User Roles
export const ROLES = {
  ADMIN: 'admin',
  TEACHER: 'teacher',
  STUDENT: 'student',
  PARENT: 'parent',
};

// Assignment Status
export const ASSIGNMENT_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  CLOSED: 'closed',
  GRADED: 'graded',
};

// Exam Status
export const EXAM_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  ACTIVE: 'active',
  COMPLETED: 'completed',
  CLOSED: 'closed',
};

// Lesson Status
export const LESSON_STATUS = {
  SCHEDULED: 'scheduled',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
};

// Grade Scale (Vietnam)
export const GRADE_SCALE = {
  EXCELLENT: { min: 8.5, max: 10, label: 'Giỏi', color: 'green' },
  GOOD: { min: 7.0, max: 8.4, label: 'Khá', color: 'blue' },
  AVERAGE: { min: 5.0, max: 6.9, label: 'Trung bình', color: 'orange' },
  WEAK: { min: 3.5, max: 4.9, label: 'Yếu', color: 'red' },
  FAIL: { min: 0, max: 3.4, label: 'Kém', color: 'red' },
};

// Attendance Status
export const ATTENDANCE_STATUS = {
  PRESENT: 'present',
  ABSENT: 'absent',
  LATE: 'late',
  EXCUSED: 'excused',
};

// PCAP Module Numbers
export const PCAP_MODULES = [1, 2, 3, 4];

// PCAP Pool Types
export const PCAP_POOL = {
  PRACTICE: 'practice',
  MINITEST: 'minitest',
  EXAM: 'exam',
};

// PCAP Question Types
export const QUESTION_TYPES = {
  SINGLE: 'single',
  MULTIPLE: 'multiple',
  TRUE_FALSE: 'true_false',
  FILL_BLANK: 'fill_blank',
};

// Date/Time Formats
export const DATE_FORMAT = {
  FULL: 'DD/MM/YYYY HH:mm',
  DATE: 'DD/MM/YYYY',
  TIME: 'HH:mm',
  ISO: 'YYYY-MM-DD',
};

// Pagination Defaults
export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 10,
  PAGE_SIZE_OPTIONS: [10, 20, 50, 100],
  MAX_PAGE_SIZE: 100,
};

// Firestore Limits
export const FIRESTORE_LIMITS = {
  MAX_BATCH_SIZE: 500,
  MAX_QUERY_RESULTS: 10000,
  MAX_ARRAY_ELEMENTS: 20000,
};

// Notification Types
export const NOTIFICATION_TYPES = {
  INFO: 'info',
  SUCCESS: 'success',
  WARNING: 'warning',
  ERROR: 'error',
  EXAM: 'exam',
  ASSIGNMENT: 'assignment',
  GRADE: 'grade',
  ATTENDANCE: 'attendance',
};

// File Upload Constraints
export const FILE_UPLOAD = {
  MAX_SIZE_MB: 10,
  ALLOWED_TYPES: ['image/jpeg', 'image/png', 'image/gif', 'application/pdf'],
};

// Badge IDs (PCAP Achievement Badges)
export const BADGE_IDS = {
  MODULE_1_COMPLETE: 'module_1_complete',
  MODULE_2_COMPLETE: 'module_2_complete',
  MODULE_3_COMPLETE: 'module_3_complete',
  MODULE_4_COMPLETE: 'module_4_complete',
  FIRST_MINITEST: 'first_minitest',
  STREAK_3: 'streak_3',
  STREAK_7: 'streak_7',
  STREAK_30: 'streak_30',
  SPEED_RUN_PASS: 'speed_run_pass',
  PERFECT_EXAM: 'perfect_exam',
};

const constants = {
  ROLES,
  ASSIGNMENT_STATUS,
  EXAM_STATUS,
  LESSON_STATUS,
  GRADE_SCALE,
  ATTENDANCE_STATUS,
  PCAP_MODULES,
  PCAP_POOL,
  QUESTION_TYPES,
  DATE_FORMAT,
  PAGINATION,
  FIRESTORE_LIMITS,
  NOTIFICATION_TYPES,
  FILE_UPLOAD,
  BADGE_IDS,
};

export default constants;
