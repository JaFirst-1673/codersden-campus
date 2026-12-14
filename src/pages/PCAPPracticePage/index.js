/**
 * PCAPPracticePage/index.js
 * Main entry point for PCAP Practice page
 *
 * This is a refactored version using component composition.
 * The original PCAPPracticePage.js is kept for reference during migration.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { Typography, Button, Row, Col, Spin, Space, Select, Card, Progress } from 'antd';
import { TrophyOutlined, TeamOutlined } from '../../theme/outlinedIcons';
import { useAuth } from '../../context/UserContext';
import { useUrlState } from '../../utils/useUrlState';
import { PCAP_MODULES, PCAP_LO_BY_MODULE } from '../../utils/learningObjectives';
import { getRoles } from '../../utils/roles';

// Components
import ModuleCard from './components/ModuleCard';
import PracticeSession from './components/PracticeSession';

// Hooks
import { usePCAPProgress } from './hooks/usePCAPProgress';
import { useQuizSession } from './hooks/useQuizSession';

// Utils
import { computeStreak } from './hooks/usePCAPProgress';

const { Title, Text } = Typography;
const { Option } = Select;

// Design tokens (matching original)
const C = {
    bg: '#F7F7F5',
    surface: '#FFFFFF',
    border: '#E4E4E0',
    text: '#18181A',
    textDim: '#6B6B6E',
    blue: '#2563EB',
    green: '#16A34A',
    purple: '#7C3AED',
    moduleColors: ['#2563EB', '#0D9488', '#7C3AED', '#DB2777', '#D97706'],
};

const MODULE_COLORS = ['#2563EB', '#0D9488', '#7C3AED', '#DB2777', '#D97706'];
const MINITEST_REQUIRED_TO_PASS = 5;

function PCAPPracticePage() {
    const { userData, allUsers, allClasses, hasRole } = useAuth();
    const currentUserId = userData?.auth?.uid;
    const isStaff = hasRole(['admin', 'teacher', 'coordinator']);

    // URL state
    const [, setModuleParam] = useUrlState('module', null);
    const [, setModeParam] = useUrlState('mode', 'practice');
    const [watchStudentParam, setWatchStudentParam] = useUrlState('watchStudent', null);
    const [classFilterParam, setClassFilterParam] = useUrlState('classFilter', null);

    // Loading
    const [loading, setLoading] = useState(true);
    const [bankByModule, setBankByModule] = useState({});

    // Badge toast
    const [badgeToast, setBadgeToast] = useState(null);

    // Use PCAP progress hook
    const { myProgress, saveProgress, isModuleComplete, moduleUnlockStatus, overallPercent } = usePCAPProgress(currentUserId, bankByModule);

    // Use quiz session hook
    const { session, examTimeLeft, examSubmitted, startPractice, submitAnswer, goToQuestion, submitSession, cancelSession, isInSession } = useQuizSession(bankByModule, myProgress, saveProgress);

    // Load question bank
    useEffect(() => {
        const loadBank = async () => {
            try {
                setLoading(true);
                const { collection, getDocs } = await import('firebase/firestore');
                const { db } = await import('../../firebaseConfig');

                const snap = await getDocs(collection(db, 'question_bank'));
                const all = snap.docs.map(d => ({ key: d.id, ...d.data() }));
                const byModule = {};

                PCAP_MODULES.forEach(m => {
                    const codes = new Set((PCAP_LO_BY_MODULE[m.module] || []).map(lo => lo.code));
                    byModule[m.module] = all.filter(q => codes.has(q.loCode) && q.type === 'mc');
                });

                setBankByModule(byModule);
            } catch (e) {
                console.error('Error loading PCAP Question Bank:', e);
            } finally {
                setLoading(false);
            }
        };

        loadBank();
    }, []);

    // Check for badges earned
    useEffect(() => {
        const checkBadges = () => {
            const existingBadges = new Set(myProgress.badges?.map(b => b.id) || []);

            // Simple badges
            const simpleBadges = [
                { id: 'first_step', check: p => Object.values(p.modules).some(m => Object.keys(m.practice?.answers || {}).length > 0) },
                { id: 'module1_done', check: p => isModuleComplete(p.modules?.[1]) },
            ];

            for (const badge of simpleBadges) {
                if (!existingBadges.has(badge.id) && badge.check(myProgress)) {
                    const newBadges = [...(myProgress.badges || []), { id: badge.id, earnedAt: Date.now() }];
                    saveProgress({ ...myProgress, badges: newBadges });
                    setBadgeToast({ icon: '', label: badge.id, desc: 'Achievement unlocked!' });
                    break;
                }
            }
        };

        if (myProgress) checkBadges();
    }, [myProgress, isModuleComplete, saveProgress]);

    // Handle module selection
    const handleModuleClick = (module) => {
        setModuleParam(module.module);
        setModeParam('practice');
        startPractice(module.module);
    };

    // Handle session submit
    const handleSubmitSession = async () => {
        await submitSession();
    };

    const students = useMemo(() => (allUsers || []).filter(u => getRoles(u).includes('student')), [allUsers]);

    // If in session, show session view
    if (isInSession && session) {
        return (
            <PracticeSession
                session={session}
                examTimeLeft={examTimeLeft}
                onSubmitAnswer={submitAnswer}
                onNavigate={goToQuestion}
                onToggleFlag={() => {}}
                onSubmit={handleSubmitSession}
                onBack={cancelSession}
            />
        );
    }

    // Show results after submission
    if (examSubmitted) {
        return (
            <div style={{ padding: 40, maxWidth: 600, margin: '0 auto' }}>
                <Card>
                    <div style={{ textAlign: 'center' }}>
                        <Title level={2}>Results</Title>
                        <Progress
                            type="circle"
                            percent={examSubmitted.percent}
                            strokeColor={examSubmitted.percent >= 70 ? C.green : C.blue}
                        />
                        <Text style={{ display: 'block', marginTop: 16 }}>
                            {examSubmitted.correct}/{examSubmitted.total} correct
                        </Text>
                        <Button
                            type="primary"
                            onClick={cancelSession}
                            style={{ marginTop: 24 }}
                        >
                            Continue
                        </Button>
                    </div>
                </Card>
            </div>
        );
    }

    // Main practice view

    const streak = computeStreak(myProgress.activity?.dates || []);

    if (loading) {
        return (
            <div style={{ textAlign: 'center', padding: 100 }}>
                <Spin size="large" />
                <Text style={{ display: 'block', marginTop: 16 }}>Loading PCAP Practice...</Text>
            </div>
        );
    }

    return (
        <div className="pcapp-root" style={{ padding: 24, background: C.bg, minHeight: '100vh' }}>
            {/* Badge toast overlay */}
            {badgeToast && (
                <div
                    onClick={() => setBadgeToast(null)}
                    style={{
                        position: 'fixed', inset: 0, zIndex: 9999,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: 'rgba(10,10,20,.82)', backdropFilter: 'blur(12px)',
                        cursor: 'pointer'
                    }}
                >
                    <div style={{ textAlign: 'center', color: '#fff' }}>
                        <div style={{ fontSize: 80 }}><TrophyOutlined /></div>
                        <Title level={2} style={{ color: '#fff' }}>{badgeToast.label}</Title>
                        <Text style={{ color: 'rgba(255,255,255,.7)' }}>{badgeToast.desc}</Text>
                    </div>
                </div>
            )}

            {/* Header */}
            <div className="pcapp-hero" style={{
                background: `linear-gradient(135deg, ${C.blue} 0%, ${C.purple} 100%)`,
                borderRadius: 10,
                padding: '24px 32px',
                marginBottom: 24,
                color: '#fff',
            }}>
                <Row justify="space-between" align="middle">
                    <Col>
                        <Title level={2} style={{ color: '#fff', margin: 0 }}>
                            PCAP Practice
                        </Title>
                        <Text style={{ color: 'rgba(255,255,255,.8)' }}>
                            Master Python programming certification
                        </Text>
                    </Col>
                    <Col>
                        <Space size="large">
                            <div style={{ textAlign: 'center' }}>
                                <div className="pcapp-mono" style={{ fontSize: 28, fontWeight: 700 }}>{overallPercent}%</div>
                                <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12 }}>Complete</Text>
                            </div>
                            <div style={{ textAlign: 'center' }}>
                                <div className="pcapp-mono" style={{ fontSize: 28, fontWeight: 700 }}>{streak}</div>
                                <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12 }}>Day Streak</Text>
                            </div>
                        </Space>
                    </Col>
                </Row>
            </div>

            {/* Teacher view: student selector */}
            {isStaff && (
                <Card style={{ marginBottom: 24 }}>
                    <Space>
                        <TeamOutlined />
                        <Select
                            placeholder="Select student to view"
                            value={watchStudentParam}
                            onChange={setWatchStudentParam}
                            style={{ width: 200 }}
                            allowClear
                        >
                            {students.map(s => (
                                <Option key={s.key} value={s.key}>{s.displayName}</Option>
                            ))}
                        </Select>
                        <Select
                            placeholder="Filter by class"
                            value={classFilterParam}
                            onChange={setClassFilterParam}
                            style={{ width: 200 }}
                            allowClear
                        >
                            {(allClasses || []).map(c => (
                                <Option key={c.key} value={c.key}>{c.className}</Option>
                            ))}
                        </Select>
                    </Space>
                </Card>
            )}

            {/* Module cards */}
            <Row gutter={[16, 16]}>
                {PCAP_MODULES.map((module, idx) => {
                    const moduleProgress = myProgress.modules?.[module.module];
                    const isUnlocked = moduleUnlockStatus[module.module];
                    const complete = isModuleComplete(moduleProgress);

                    return (
                        <Col xs={24} sm={12} lg={8} xl={6} key={module.module}>
                            <ModuleCard
                                module={{
                                    ...module,
                                    totalQuestions: bankByModule[module.module]?.length || 0,
                                    minitestCount: MINITEST_REQUIRED_TO_PASS,
                                }}
                                progress={moduleProgress}
                                isUnlocked={isUnlocked}
                                isComplete={complete}
                                color={MODULE_COLORS[idx]}
                                onClick={handleModuleClick}
                            />
                        </Col>
                    );
                })}
            </Row>
        </div>
    );
}

export default PCAPPracticePage;
