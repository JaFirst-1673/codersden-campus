/**
 * usePCAPProgress.js
 * Hook for managing PCAP practice progress state
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { collection, getDocs, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../../firebaseConfig';
import { PCAP_MODULES } from '../../../utils/learningObjectives';

// Default progress structure
export const defaultProgress = () => ({
    modules: PCAP_MODULES.reduce((acc, m) => {
        acc[m.module] = {
            practice: { questionIds: [], answers: {} },
            minitests: {},
        };
        return acc;
    }, {}),
    mockExam: { attempts: [] },
    activity: { dates: [] },
    badges: [],
});

// Today string helper
export const todayStr = () => new Date().toISOString().slice(0, 10);

// Compute streak
export const computeStreak = (dates) => {
    if (!dates || dates.length === 0) return 0;
    const set = new Set(dates);
    const oneDay = 86400000;
    let d = new Date();
    d.setHours(0, 0, 0, 0);
    if (!set.has(d.toISOString().slice(0, 10))) d = new Date(d.getTime() - oneDay);
    let streak = 0;
    while (set.has(d.toISOString().slice(0, 10))) { streak++; d = new Date(d.getTime() - oneDay); }
    return streak;
};

/**
 * Hook for PCAP progress management
 */
export function usePCAPProgress(currentUserId, bankByModule) {
    const [myProgress, setMyProgress] = useState(defaultProgress);
    const [allProgress, setAllProgress] = useState({});
    const [progressVersion, setProgressVersion] = useState(0);

    // Load user's progress
    useEffect(() => {
        if (!currentUserId) return;

        const loadProgress = async () => {
            try {
                const snap = await getDoc(doc(db, 'pcap_progress', currentUserId));
                if (snap.exists()) {
                    setMyProgress(snap.data());
                } else {
                    setMyProgress(defaultProgress());
                }
            } catch (e) {
                console.error('Error loading PCAP progress:', e);
                setMyProgress(defaultProgress());
            }
        };

        loadProgress();
    }, [currentUserId, progressVersion]);

    // Load all progress (for teacher view)
    useEffect(() => {
        const loadAllProgress = async () => {
            try {
                const snap = await getDocs(collection(db, 'pcap_progress'));
                const progressMap = {};
                snap.docs.forEach(d => { progressMap[d.id] = d.data(); });
                setAllProgress(progressMap);
            } catch (e) {
                console.error('Error loading all progress:', e);
            }
        };
        loadAllProgress();
    }, []);

    // Save progress to Firestore
    const saveProgress = useCallback(async (newProgress) => {
        if (!currentUserId) return;
        try {
            const updated = {
                ...newProgress,
                activity: {
                    ...newProgress.activity,
                    dates: [...new Set([...newProgress.activity.dates, todayStr()])],
                },
            };
            await setDoc(doc(db, 'pcap_progress', currentUserId), updated);
            setMyProgress(updated);
            setProgressVersion(v => v + 1);
        } catch (e) {
            console.error('Error saving PCAP progress:', e);
        }
    }, [currentUserId]);

    // Answer a practice question
    const answerQuestion = useCallback(async (moduleNum, questionId, answer) => {
        const module = myProgress.modules?.[moduleNum];
        if (!module) return;

        const updated = {
            ...myProgress,
            modules: {
                ...myProgress.modules,
                [moduleNum]: {
                    ...module,
                    practice: {
                        ...module.practice,
                        answers: {
                            ...module.practice.answers,
                            [questionId]: {
                                answer,
                                answeredAt: Date.now(),
                            },
                        },
                    },
                },
            },
        };

        await saveProgress(updated);
    }, [myProgress, saveProgress]);

    // Check if module is complete
    const isModuleComplete = useCallback((moduleProgress) => {
        if (!moduleProgress) return false;
        const allQuestions = bankByModule[moduleProgress?.moduleNum] || [];
        const answered = Object.keys(moduleProgress.practice?.answers || {}).length;
        const minitestsPassed = Object.values(moduleProgress.minitests || {})
            .filter(x => x.status === 'passed').length;
        return answered >= allQuestions.length && minitestsPassed >= 5;
    }, [bankByModule]);

    // Get module unlock status
    const moduleUnlockStatus = useMemo(() => {
        const status = {};
        PCAP_MODULES.forEach((m, idx) => {
            const prev = idx === 0 ? null : PCAP_MODULES[idx - 1];
            const isUnlocked = idx === 0 || isModuleComplete(myProgress.modules?.[prev.module]);
            status[m.module] = isUnlocked;
        });
        return status;
    }, [myProgress, isModuleComplete]);

    // Get overall progress percentage
    const overallPercent = useMemo(() => {
        const completed = PCAP_MODULES.filter(m => isModuleComplete(myProgress.modules?.[m.module])).length;
        return Math.round((completed / PCAP_MODULES.length) * 100);
    }, [myProgress, isModuleComplete]);

    return {
        myProgress,
        allProgress,
        progressVersion,
        saveProgress,
        answerQuestion,
        isModuleComplete,
        moduleUnlockStatus,
        overallPercent,
        refreshProgress: () => setProgressVersion(v => v + 1),
    };
}

export default usePCAPProgress;
