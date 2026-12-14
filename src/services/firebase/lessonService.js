/**
 * lessonService.js
 * Lesson-related Firestore operations
 */

import {
  collection, doc, getDoc, getDocs, updateDoc, addDoc, deleteDoc, query, where, orderBy, onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { COLLECTIONS } from './collections';

/**
 * Get all lessons
 */
export async function getAllLessons() {
  const snap = await getDocs(collection(db, COLLECTIONS.LESSONS));
  return snap.docs.map(d => ({ key: d.id, ...d.data() }));
}

/**
 * Get lesson by ID
 */
export async function getLessonById(lessonId) {
  const snap = await getDoc(doc(db, COLLECTIONS.LESSONS, lessonId));
  return snap.exists() ? { key: snap.id, ...snap.data() } : null;
}

/**
 * Get lessons by class
 */
export async function getLessonsByClass(classId) {
  const q = query(
    collection(db, COLLECTIONS.LESSONS),
    where('classId', '==', classId)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ key: d.id, ...d.data() }));
}

/**
 * Create lesson
 */
export async function createLesson(data) {
  const docRef = await addDoc(collection(db, COLLECTIONS.LESSONS), {
    ...data,
    status: 'scheduled',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return docRef.id;
}

/**
 * Update lesson
 */
export async function updateLesson(lessonId, data) {
  await updateDoc(doc(db, COLLECTIONS.LESSONS, lessonId), {
    ...data,
    updatedAt: serverTimestamp()
  });
}

/**
 * Update lesson with student evaluation data (attendance, scores, evaluations)
 */
export async function updateLessonWithEvaluations(lessonId, evaluationData, lesson) {
  const { studentAttendance, studentEvaluations, studentScores } = evaluationData;
  await updateDoc(doc(db, COLLECTIONS.LESSONS, lessonId), {
    studentAttendance,
    studentEvaluations,
    studentScores,
    status: 'completed',
    completedAt: lesson.completedAt || new Date(),
    updatedAt: serverTimestamp()
  });
}

/**
 * Delete lesson
 */
export async function deleteLesson(lessonId) {
  await deleteDoc(doc(db, COLLECTIONS.LESSONS, lessonId));
}

/**
 * Subscribe to lessons by class (real-time)
 */
export function subscribeToLessonsByClass(classId, callback) {
  const q = query(
    collection(db, COLLECTIONS.LESSONS),
    where('classId', '==', classId),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, (snap) => {
    const lessons = snap.docs.map(d => ({ key: d.id, ...d.data() }));
    callback(lessons);
  });
}

/**
 * Subscribe to single lesson (real-time)
 */
export function subscribeToLesson(lessonId, callback) {
  return onSnapshot(doc(db, COLLECTIONS.LESSONS, lessonId), (snap) => {
    if (snap.exists()) {
      callback({ key: snap.id, ...snap.data() });
    } else {
      callback(null);
    }
  });
}

const lessonServiceApi = {
  getAllLessons,
  getLessonById,
  getLessonsByClass,
  createLesson,
  updateLesson,
  updateLessonWithEvaluations,
  deleteLesson,
  subscribeToLessonsByClass,
  subscribeToLesson,
};

export default lessonServiceApi;
