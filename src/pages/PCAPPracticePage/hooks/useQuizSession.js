/**
 * useQuizSession.js
 * Hook for managing quiz/exam session state
 */

import { useState, useCallback, useEffect } from 'react';
// Note: This file uses relative imports from its location in hooks/

// Shuffle utility
const shuffleArray = arr => [...arr].sort(() => Math.random() - 0.5);

/**
 * Hook for managing quiz session state
 */
export function useQuizSession(bankByModule, myProgress, saveProgress) {
    const [session, setSession] = useState(null);
    const [examTimeLeft, setExamTimeLeft] = useState(null);
    const [examSubmitted, setExamSubmitted] = useState(null);
    const [confirmingSubmit, setConfirmingSubmit] = useState(false);
    const [reviewingAttempt, setReviewingAttempt] = useState(null);
    const [minitestSetsCache, setMinitestSetsCache] = useState({});

    // Start practice session
    const startPractice = useCallback((moduleNum) => {
        const questions = bankByModule[moduleNum] || [];
        if (questions.length === 0) return;

        const shuffledQuestions = shuffleArray(questions);
        setSession({
            type: 'practice',
            moduleNum,
            questions: shuffledQuestions,
            currentIndex: 0,
            localAnswers: {},
        });
        setExamTimeLeft(null);
        setExamSubmitted(null);
    }, [bankByModule]);

    // Start mini test
    const startMiniTest = useCallback((moduleNum, slot) => {
        const questions = bankByModule[moduleNum] || [];
        if (questions.length === 0) return;

        // Get fixed set for this slot (or generate new one)
        let questionIds = minitestSetsCache[moduleNum]?.[slot];
        if (!questionIds) {
            questionIds = shuffleArray(questions).slice(0, 10).map(q => q.key);
            setMinitestSetsCache(prev => ({
                ...prev,
                [moduleNum]: {
                    ...prev[moduleNum],
                    [slot]: questionIds,
                },
            }));
        }

        const sessionQuestions = questionIds.map(id => questions.find(q => q.key === id)).filter(Boolean);

        setSession({
            type: 'minitest',
            moduleNum,
            slot,
            questions: sessionQuestions,
            currentIndex: 0,
            localAnswers: {},
            startTime: Date.now(),
            attempts: myProgress.modules?.[moduleNum]?.minitests?.[slot]?.attempts || [],
        });
        setExamTimeLeft(5 * 60); // 5 minutes
        setExamSubmitted(null);
    }, [bankByModule, minitestSetsCache, myProgress]);

    // Submit answer
    const submitAnswer = useCallback((questionId, answer) => {
        setSession(prev => {
            if (!prev) return null;
            return {
                ...prev,
                localAnswers: {
                    ...prev.localAnswers,
                    [questionId]: answer,
                },
            };
        });
    }, []);

    // Navigate to question
    const goToQuestion = useCallback((index) => {
        setSession(prev => {
            if (!prev) return null;
            return {
                ...prev,
                currentIndex: Math.max(0, Math.min(index, prev.questions.length - 1)),
            };
        });
    }, []);

    // Calculate score
    const calculateScore = useCallback((questions, answers) => {
        let correct = 0;
        questions.forEach(q => {
            const userAnswer = answers[q.key];
            const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
            if (userAnswer && correctSet.has(String(userAnswer).trim())) {
                correct++;
            }
        });
        return {
            correct,
            total: questions.length,
            percent: Math.round((correct / questions.length) * 100),
        };
    }, []);

    // Submit session
    const submitSession = useCallback(async () => {
        if (!session) return null;

        const score = calculateScore(session.questions, session.localAnswers);

        if (session.type === 'practice') {
            // Save practice answers to progress
            const updatedProgress = { ...myProgress };
            const module = updatedProgress.modules?.[session.moduleNum] || { practice: { answers: {} } };

            Object.entries(session.localAnswers).forEach(([qId, answer]) => {
                module.practice.answers[qId] = {
                    answer,
                    answeredAt: Date.now(),
                };
            });

            updatedProgress.modules[session.moduleNum] = module;
            await saveProgress(updatedProgress);
        }

        if (session.type === 'minitest') {
            const moduleNum = session.moduleNum;
            const slot = session.slot;
            const passed = score.percent >= 70;

            // Update progress with mini test result
            const updatedProgress = { ...myProgress };
            const module = updatedProgress.modules?.[moduleNum] || { minitests: {} };
            const currentAttempts = module.minitests?.[slot]?.attempts || [];
            const newAttempts = [...currentAttempts, {
                score: score.percent,
                completedAt: Date.now(),
                answers: session.localAnswers,
            }];

            module.minitests = {
                ...module.minitests,
                [slot]: {
                    status: passed ? 'passed' : 'failed',
                    attempts: newAttempts,
                    bestScore: Math.max(
                        module.minitests?.[slot]?.bestScore || 0,
                        score.percent
                    ),
                },
            };

            updatedProgress.modules[moduleNum] = module;
            await saveProgress(updatedProgress);
        }

        setExamSubmitted(score);
        setSession(null);

        return score;
    }, [session, myProgress, saveProgress, calculateScore]);

    // Cancel session
    const cancelSession = useCallback(() => {
        setSession(null);
        setExamTimeLeft(null);
        setExamSubmitted(null);
        setConfirmingSubmit(false);
    }, []);

    // Timer effect
    useEffect(() => {
        if (examTimeLeft === null || examTimeLeft <= 0) return;

        const timer = setInterval(() => {
            setExamTimeLeft(prev => {
                if (prev === null || prev <= 1) {
                    clearInterval(timer);
                    submitSession();
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [examTimeLeft, submitSession]);

    return {
        // State
        session,
        examTimeLeft,
        examSubmitted,
        confirmingSubmit,
        reviewingAttempt,

        // Actions
        startPractice,
        startMiniTest,
        submitAnswer,
        goToQuestion,
        submitSession,
        cancelSession,
        setConfirmingSubmit,
        setReviewingAttempt,

        // Computed
        isInSession: !!session,
        currentQuestion: session?.questions?.[session?.currentIndex],
        progress: session ? {
            answered: Object.keys(session.localAnswers).length,
            total: session.questions.length,
        } : null,
    };
}

export default useQuizSession;
