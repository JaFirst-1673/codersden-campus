/**
 * courseProgressService.js
 * Track student course progress with Firebase
 */

import { db } from '../../firebaseConfig';
import {
  collection, doc, getDocs, updateDoc, addDoc, query, where, orderBy, limit, serverTimestamp, onSnapshot,
} from 'firebase/firestore';
import { auth } from '../../firebaseConfig';

const COLLECTIONS = {
  COURSE_PROGRESS: 'courseProgress',
  LESSON_COMPLETION: 'lessonCompletions',
  MODULE_PROGRESS: 'moduleProgress',
};

const getUserId = () => auth?.currentUser?.uid || 'anonymous';

// Course Progress Service
export const courseProgressService = {
  // Initialize or get course progress for a user
  async getProgress(courseId, userId = null) {
    const uid = userId || getUserId();
    const q = query(
      collection(db, COLLECTIONS.COURSE_PROGRESS),
      where('userId', '==', uid),
      where('courseId', '==', courseId),
      limit(1)
    );
    const snap = await getDocs(q);

    if (!snap.empty) {
      return { key: snap.docs[0].id, ...snap.docs[0].data() };
    }

    // Create new progress
    const newProgress = {
      userId: uid,
      courseId,
      enrolledAt: serverTimestamp(),
      lastActivityAt: serverTimestamp(),
      completedLessons: [],
      completedModules: [],
      overallProgress: 0,
      totalTimeSpent: 0, // in seconds
      streak: 0,
      currentLesson: null,
      status: 'in_progress',
    };

    const docRef = await addDoc(collection(db, COLLECTIONS.COURSE_PROGRESS), newProgress);
    return { ...newProgress, key: docRef.id };
  },

  // Update lesson completion
  async completeLesson(courseId, lessonId, data = {}) {
    const uid = getUserId();
    const progress = await this.getProgress(courseId, uid);

    if (!progress.completedLessons.includes(lessonId)) {
      const completedLessons = [...progress.completedLessons, lessonId];

      await updateDoc(doc(db, COLLECTIONS.COURSE_PROGRESS, progress.key), {
        completedLessons,
        lastActivityAt: serverTimestamp(),
      });

      // Log completion
      await addDoc(collection(db, COLLECTIONS.LESSON_COMPLETION), {
        userId: uid,
        courseId,
        lessonId,
        completedAt: serverTimestamp(),
        ...data,
      });
    }

    return true;
  },

  // Complete module
  async completeModule(courseId, moduleId, data = {}) {
    const uid = getUserId();
    const progress = await this.getProgress(courseId, uid);

    if (!progress.completedModules.includes(moduleId)) {
      const completedModules = [...progress.completedModules, moduleId];

      await updateDoc(doc(db, COLLECTIONS.COURSE_PROGRESS, progress.key), {
        completedModules,
        lastActivityAt: serverTimestamp(),
      });

      // Log module completion
      await addDoc(collection(db, COLLECTIONS.MODULE_PROGRESS), {
        userId: uid,
        courseId,
        moduleId,
        completedAt: serverTimestamp(),
        ...data,
      });
    }

    return true;
  },

  // Update time spent
  async updateTimeSpent(courseId, additionalSeconds) {
    const progress = await this.getProgress(courseId);
    await updateDoc(doc(db, COLLECTIONS.COURSE_PROGRESS, progress.key), {
      totalTimeSpent: (progress.totalTimeSpent || 0) + additionalSeconds,
      lastActivityAt: serverTimestamp(),
    });
  },

  // Update overall progress percentage
  async updateProgress(courseId, totalLessons, totalModules) {
    const progress = await this.getProgress(courseId);

    const lessonProgress = totalLessons > 0
      ? (progress.completedLessons.length / totalLessons) * 70
      : 0;
    const moduleProgress = totalModules > 0
      ? (progress.completedModules.length / totalModules) * 30
      : 0;

    const overallProgress = Math.round(lessonProgress + moduleProgress);
    const status = overallProgress >= 100 ? 'completed' : 'in_progress';

    await updateDoc(doc(db, COLLECTIONS.COURSE_PROGRESS, progress.key), {
      overallProgress,
      status,
      lastActivityAt: serverTimestamp(),
    });

    return overallProgress;
  },

  // Get all progress for a user
  async getAllProgress(userId = null) {
    const uid = userId || getUserId();
    const q = query(
      collection(db, COLLECTIONS.COURSE_PROGRESS),
      where('userId', '==', uid)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ key: d.id, ...d.data() }));
  },

  // Get leaderboard by progress
  async getLeaderboard(courseId, limitCount = 10) {
    const q = query(
      collection(db, COLLECTIONS.COURSE_PROGRESS),
      where('courseId', '==', courseId),
      orderBy('overallProgress', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ key: d.id, ...d.data() }));
  },

  // Subscribe to progress (real-time)
  subscribeToProgress(courseId, callback, userId = null) {
    const uid = userId || getUserId();
    const q = query(
      collection(db, COLLECTIONS.COURSE_PROGRESS),
      where('userId', '==', uid),
      where('courseId', '==', courseId),
      limit(1)
    );
    return onSnapshot(q, (snap) => {
      if (!snap.empty) {
        callback({ key: snap.docs[0].id, ...snap.docs[0].data() });
      }
    });
  },
};

// Analytics Service
export const analyticsService = {
  // Get dashboard stats
  async getDashboardStats(userId = null) {
    const uid = userId || getUserId();

    // Get all course progress
    const progressData = await courseProgressService.getAllProgress(uid);

    // Calculate stats
    const totalCourses = progressData.length;
    const completedCourses = progressData.filter(p => p.status === 'completed').length;
    const totalTimeSpent = progressData.reduce((sum, p) => sum + (p.totalTimeSpent || 0), 0);
    const avgProgress = totalCourses > 0
      ? Math.round(progressData.reduce((sum, p) => sum + (p.overallProgress || 0), 0) / totalCourses)
      : 0;

    // Get recent activity
    const completionsSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.LESSON_COMPLETION),
        where('userId', '==', uid),
        orderBy('completedAt', 'desc'),
        limit(10)
      )
    );

    const recentActivity = completionsSnap.docs.map(d => ({
      key: d.id,
      ...d.data(),
    }));

    return {
      totalCourses,
      completedCourses,
      totalTimeSpent,
      totalTimeFormatted: formatDuration(totalTimeSpent),
      avgProgress,
      recentActivity,
    };
  },

  // Get weekly stats
  async getWeeklyStats(userId = null) {
    const uid = userId || getUserId();
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const completionsSnap = await getDocs(
      query(
        collection(db, COLLECTIONS.LESSON_COMPLETION),
        where('userId', '==', uid),
        where('completedAt', '>=', weekAgo)
      )
    );

    const dailyStats = {};
    completionsSnap.docs.forEach(d => {
      const date = d.data().completedAt?.toDate?.()?.toISOString().slice(0, 10);
      if (date) {
        dailyStats[date] = (dailyStats[date] || 0) + 1;
      }
    });

    return {
      totalCompletions: completionsSnap.size,
      dailyStats,
    };
  },

  // Get course analytics (admin)
  async getCourseAnalytics(courseId) {
    const q = query(
      collection(db, COLLECTIONS.COURSE_PROGRESS),
      where('courseId', '==', courseId)
    );
    const snap = await getDocs(q);

    const students = snap.docs.map(d => d.data());
    const totalStudents = students.length;
    const completedStudents = students.filter(s => s.status === 'completed').length;
    const avgProgress = totalStudents > 0
      ? Math.round(students.reduce((sum, s) => sum + (s.overallProgress || 0), 0) / totalStudents)
      : 0;

    return {
      totalStudents,
      completedStudents,
      completionRate: totalStudents > 0 ? Math.round((completedStudents / totalStudents) * 100) : 0,
      avgProgress,
    };
  },
};

// Format duration
const formatDuration = (seconds) => {
  if (!seconds) return '0h';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
};

const progressServices = { courseProgressService, analyticsService };

export default progressServices;
