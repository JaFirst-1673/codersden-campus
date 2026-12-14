/**
 * ModuleCard.js
 * Card component for displaying a PCAP module
 */

import React, { useState } from 'react';
import { Typography, Progress, Tag, Tooltip } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import { LockOutlined, ThunderboltOutlined, BookOutlined } from '../../../theme/outlinedIcons';

const { Text } = Typography;


const ModuleCard = ({
    module,
    progress,
    isUnlocked,
    isComplete,
    color,
    onClick,
}) => {
    const [tiltStyle, setTiltStyle] = useState({});

    const answered = Object.keys(progress?.practice?.answers || {}).length;
    const total = module.totalQuestions || 0;
    const percent = total > 0 ? Math.round((answered / total) * 100) : 0;

    const handleMouseMove = (e) => {
        if (!isUnlocked) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        const rotateX = (y - centerY) / 20;
        const rotateY = (centerX - x) / 20;
        setTiltStyle({
            transform: `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale(1.02)`,
            transition: 'transform 0.1s ease-out',
        });
    };

    const handleMouseLeave = () => {
        setTiltStyle({});
    };

    return (
        <div
            className={`pcapp-module-card ${isUnlocked ? 'unlocked' : 'locked'}`}
            style={{
                '--mod-color': color,
                cursor: isUnlocked ? 'pointer' : 'not-allowed',
                opacity: isUnlocked ? 1 : 0.6,
                ...tiltStyle,
            }}
            onClick={() => isUnlocked && onClick?.(module)}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
        >
            {/* Module color accent bar */}
            <div style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: 4,
                background: isUnlocked ? color : '#ccc',
                opacity: isComplete ? 1 : 0.5,
            }} />

            {/* Lock overlay */}
            {!isUnlocked && (
                <div style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(255,255,255,0.7)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 10,
                }}>
                    <LockOutlined style={{ fontSize: 28, color: '#9CA3AF' }} />
                </div>
            )}

            {/* Content */}
            <div style={{ padding: '16px 20px 16px 24px' }}>
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
                    <div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: color, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
                            Module {module.module}
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 700, color: '#18181A' }}>
                            {module.name}
                        </div>
                    </div>

                    {/* Status badge */}
                    {isComplete ? (
                        <Tag color="success" icon={<CheckCircleOutlined />}>
                            Complete
                        </Tag>
                    ) : isUnlocked ? (
                        <Tag color="processing" icon={<ThunderboltOutlined />}>
                            In Progress
                        </Tag>
                    ) : (
                        <Tag icon={<LockOutlined />}>Locked</Tag>
                    )}
                </div>

                {/* Description */}
                <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 16, lineHeight: 1.5 }}>
                    {module.description}
                </Text>

                {/* Progress */}
                <div style={{ marginBottom: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <Text style={{ fontSize: 12, color: '#6B6B6E' }}>
                            <BookOutlined style={{ marginRight: 4 }} />
                            Practice Progress
                        </Text>
                        <Text className="pcapp-mono" style={{ fontSize: 12, fontWeight: 600, color: '#18181A' }}>
                            {answered}/{total}
                        </Text>
                    </div>
                    <Progress
                        percent={percent}
                        showInfo={false}
                        strokeColor={isComplete ? '#16A34A' : color}
                        trailColor="#E4E4E0"
                        size="small"
                    />
                </div>

                {/* Mini test status */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {Array.from({ length: module.minitestCount || 5 }, (_, i) => {
                        const mt = progress?.minitests?.[i + 1];
                        const passed = mt?.status === 'passed';
                        return (
                            <Tooltip key={i} title={`Mini Test ${i + 1}${passed ? ' - Passed' : mt?.status === 'failed' ? ' - Failed' : ''}`}>
                                <div style={{
                                    width: 20,
                                    height: 20,
                                    borderRadius: 4,
                                    background: passed ? '#16A34A' : mt ? '#FEF2F2' : '#F2F2EF',
                                    border: `1.5px solid ${passed ? '#16A34A' : '#E4E4E0'}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: 10,
                                    color: passed ? '#fff' : '#9CA3AF',
                                }}>
                                    {passed ? '✓' : i + 1}
                                </div>
                            </Tooltip>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

export default ModuleCard;
