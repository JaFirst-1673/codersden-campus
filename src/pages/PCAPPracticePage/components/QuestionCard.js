/**
 * QuestionCard.js
 * Card component for displaying a single PCAP question
 */

import React from 'react';
import { Typography, Space } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { getQuestionOptions, isAnswerCorrect } from '../utils/helpers';

const { Text } = Typography;

const QuestionCard = ({
    question,
    index,
    total,
    selected,
    onSelect,
    showFeedback,
    locked,
}) => {
    const options = getQuestionOptions(question);
    const correct = isAnswerCorrect(question, selected);

    const getOptionStyle = (optKey) => {
        const base = {
            padding: '12px 16px',
            borderRadius: 8,
            border: '1.5px solid',
            borderColor: '#E4E4E0',
            background: '#fff',
            cursor: locked ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            opacity: locked ? 0.7 : 1,
        };

        if (showFeedback && selected === optKey) {
            return {
                ...base,
                borderColor: correct ? '#16A34A' : '#DC2626',
                background: correct ? '#F0FDF4' : '#FEF2F2',
            };
        }

        if (selected === optKey) {
            return {
                ...base,
                borderColor: '#2563EB',
                background: '#EFF4FF',
            };
        }

        return base;
    };

    return (
        <div className="pcapp-question-card" style={{ marginBottom: 24 }}>
            {/* Question header */}
            <div style={{
                display: 'flex',
                gap: 12,
                marginBottom: 16,
                padding: '12px 16px',
                background: '#F7F7F5',
                borderRadius: 8,
                border: '1px solid #E4E4E0',
            }}>
                <Text className="pcapp-mono" style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#2563EB',
                    background: '#EFF4FF',
                    padding: '2px 8px',
                    borderRadius: 4,
                }}>
                    Q{index + 1}/{total}
                </Text>
                <Text style={{ fontSize: 14, color: '#18181A', flex: 1 }}>
                    {question.question || question.text}
                </Text>
            </div>

            {/* Options */}
            <Space direction="vertical" style={{ width: '100%' }} size={8}>
                {options.map((opt) => (
                    <div
                        key={opt.key}
                        style={getOptionStyle(opt.key)}
                        onClick={() => !locked && onSelect?.(opt.key)}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {/* Letter badge */}
                            <div style={{
                                width: 28,
                                height: 28,
                                borderRadius: 6,
                                background: selected === opt.key ? '#2563EB' : '#F2F2EF',
                                color: selected === opt.key ? '#fff' : '#6B6B6E',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 600,
                                fontSize: 13,
                                flexShrink: 0,
                            }}>
                                {opt.key}
                            </div>

                            {/* Option text */}
                            <Text style={{
                                flex: 1,
                                color: '#18181A',
                                fontSize: 14,
                            }}>
                                {opt.val}
                            </Text>

                            {/* Feedback icons */}
                            {showFeedback && selected === opt.key && (
                                correct ? (
                                    <CheckCircleOutlined style={{ color: '#16A34A', fontSize: 18 }} />
                                ) : (
                                    <CloseCircleOutlined style={{ color: '#DC2626', fontSize: 18 }} />
                                )
                            )}
                        </div>
                    </div>
                ))}
            </Space>

            {/* Explanation (shown after answer) */}
            {showFeedback && question.explanation && (
                <div style={{
                    marginTop: 16,
                    padding: '12px 16px',
                    background: '#F5F3FF',
                    borderRadius: 8,
                    border: '1px solid #C4B5FD',
                }}>
                    <Text style={{ fontSize: 12, fontWeight: 600, color: '#7C3AED', display: 'block', marginBottom: 4 }}>
                         Explanation
                    </Text>
                    <Text style={{ fontSize: 13, color: '#52525B', lineHeight: 1.6 }}>
                        {question.explanation}
                    </Text>
                </div>
            )}
        </div>
    );
};

export default QuestionCard;
