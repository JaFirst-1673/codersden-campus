/**
 * PracticeSession.js
 * Practice session view component
 */

import React from 'react';
import { Typography, Button, Progress, Space } from 'antd';
import { ArrowLeftOutlined, ArrowRightOutlined, CheckCircleOutlined } from '@ant-design/icons';
import QuestionCard from './QuestionCard';
import { formatTime } from '../utils/helpers';

const { Text } = Typography;

const PracticeSession = ({
    session,
    examTimeLeft,
    onSubmitAnswer,
    onNavigate,
    onToggleFlag,
    onSubmit,
    onBack,
}) => {
    // Derived state - no hooks here
    const currentQ = session?.questions?.[session?.currentIndex];
    const selectedAnswer = session?.localAnswers?.[currentQ?.key];
    const total = session?.questions?.length || 0;
    const answeredCount = Object.keys(session?.localAnswers || {}).length;
    const progress = Math.round((answeredCount / total) * 100);
    const showFeedback = !!selectedAnswer;

    // Handle callbacks - defined before conditional
    const handleSelectAnswer = React.useCallback((answer) => {
        if (!currentQ) return;
        onSubmitAnswer(currentQ.key, answer);
    }, [currentQ, onSubmitAnswer]);

    const handleNext = React.useCallback(() => {
        if (session?.currentIndex < total - 1) {
            onNavigate(session.currentIndex + 1);
        }
    }, [session?.currentIndex, total, onNavigate]);

    const handlePrev = React.useCallback(() => {
        if (session?.currentIndex > 0) {
            onNavigate(session.currentIndex - 1);
        }
    }, [session?.currentIndex, onNavigate]);

    // Conditional rendering AFTER all hooks
    if (!session || !currentQ) {
        return (
            <div style={{ textAlign: 'center', padding: 60 }}>
                <Text>Loading question...</Text>
            </div>
        );
    }

    return (
        <div className="pcapp-session">
            {/* Header */}
            <div className="pcapp-session-header" style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '12px 16px',
                background: '#fff',
                borderBottom: '1px solid #E4E4E0',
            }}>
                <Button
                    icon={<ArrowLeftOutlined />}
                    onClick={onBack}
                    style={{ borderRadius: 8 }}
                >
                    Exit
                </Button>

                {/* Timer (for timed modes) */}
                {examTimeLeft !== null && (
                    <div style={{
                        fontFamily: "var(--ui-font, Inter, sans-serif)",
                        fontSize: 16,
                        fontWeight: 600,
                        color: examTimeLeft < 60 ? '#DC2626' : '#18181A',
                    }}>
                        {formatTime(examTimeLeft)}
                    </div>
                )}

                {/* Progress */}
                <div style={{ textAlign: 'right' }}>
                    <Text className="pcapp-mono" style={{ fontSize: 14, fontWeight: 600 }}>
                        {answeredCount}/{total}
                    </Text>
                    <Progress
                        percent={progress}
                        showInfo={false}
                        strokeColor="#2563EB"
                        trailColor="#E4E4E0"
                        size="small"
                        style={{ width: 120, marginTop: 4 }}
                    />
                </div>
            </div>

            {/* Question area */}
            <div className="pcapp-session-body" style={{
                display: 'flex',
                flex: 1,
                overflow: 'hidden',
            }}>
                <div style={{
                    flex: 1,
                    padding: 24,
                    overflowY: 'auto',
                }}>
                    <QuestionCard
                        question={currentQ}
                        index={session.currentIndex}
                        total={total}
                        selected={selectedAnswer}
                        onSelect={handleSelectAnswer}
                        showFeedback={showFeedback}
                        locked={false}
                    />
                </div>

                {/* Question sidebar */}
                <div className="pcapp-session-sidebar" style={{
                    width: 200,
                    background: '#F7F7F5',
                    borderLeft: '1px solid #E4E4E0',
                    padding: 16,
                    overflowY: 'auto',
                }}>
                    <Text style={{ fontSize: 12, fontWeight: 600, color: '#6B6B6E', display: 'block', marginBottom: 12 }}>
                        Questions
                    </Text>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
                        {session.questions.map((q, i) => {
                            const answered = !!session.localAnswers?.[q.key];
                            const flagged = session.flaggedQuestions?.has(q.key);
                            const current = i === session.currentIndex;

                            return (
                                <div
                                    key={q.key}
                                    onClick={() => onNavigate(i)}
                                    style={{
                                        width: 28,
                                        height: 28,
                                        borderRadius: 6,
                                        background: current ? '#2563EB' : answered ? '#16A34A' : '#fff',
                                        color: (current || answered) ? '#fff' : '#6B6B6E',
                                        border: current ? 'none' : '1.5px solid #E4E4E0',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontSize: 11,
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        position: 'relative',
                                    }}
                                >
                                    {i + 1}
                                    {flagged && (
                                        <span style={{
                                            position: 'absolute',
                                            top: -2,
                                            right: -2,
                                            fontSize: 8,
                                        }}></span>
                                    )}
                                </div>
                            );
                        })}
                    </div>

                    {/* Navigation */}
                    <div style={{ marginTop: 24 }}>
                        <Space direction="vertical" style={{ width: '100%' }}>
                            <Button
                                icon={<ArrowLeftOutlined />}
                                onClick={handlePrev}
                                disabled={session.currentIndex === 0}
                                block
                            >
                                Previous
                            </Button>
                            <Button
                                icon={<ArrowRightOutlined />}
                                onClick={handleNext}
                                disabled={session.currentIndex === total - 1}
                                block
                            >
                                Next
                            </Button>
                            <Button
                                type="primary"
                                icon={<CheckCircleOutlined />}
                                onClick={onSubmit}
                                disabled={answeredCount < total}
                                block
                            >
                                Submit
                            </Button>
                        </Space>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default PracticeSession;
