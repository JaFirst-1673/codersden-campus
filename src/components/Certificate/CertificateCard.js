/**
 * CertificateCard
 * Component hiển thị 1 certificate trong danh sách
 */

import React from 'react';
import { Card, Tag, Button, Tooltip, Space, Typography } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import {
    CalendarOutlined, BookOutlined, CodeOutlined, DownloadOutlined, EyeOutlined, LinkOutlined,
} from '../../theme/outlinedIcons';

const { Text, Title } = Typography;

const CertificateCard = ({
    certificate,
    onPreview,
    onDownload,
    onCopyLink,
    showActions = true,
}) => {
    const {
        certCode,
        studentName,
        type,
        courseName,
        hocPhan,
        moduleNumber,
        moduleName,
        completedAt,
        status,
        imageUrl,
    } = certificate;

    // Format date
    const formatDate = (timestamp) => {
        if (!timestamp) return 'N/A';
        const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
        return date.toLocaleDateString('vi-VN', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
        });
    };

    const isCourse = type === 'course';
    const isActive = status === 'active';
    const issuedDate = formatDate(completedAt);

    // Colors
    const cardStyle = {
        borderRadius: 16,
        border: isActive ? '1px solid #e2e8f0' : '1px solid #ef4444',
        boxShadow: '0 4px 18px rgba(30,41,59,0.06)',
        overflow: 'hidden',
    };

    const headerBg = isCourse
        ? 'linear-gradient(135deg, #3b82f6 0%, #6366f1 100%)'
        : 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)';

    return (
        <Card style={cardStyle} bodyStyle={{ padding: 0 }}>
            {/* Header */}
            <div style={{
                background: headerBg,
                padding: '16px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                        width: 44,
                        height: 44,
                        borderRadius: 12,
                        background: 'rgba(255,255,255,0.2)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}>
                        {isCourse ? (
                            <BookOutlined style={{ fontSize: 22, color: '#fff' }} />
                        ) : (
                            <CodeOutlined style={{ fontSize: 22, color: '#fff' }} />
                        )}
                    </div>
                    <div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>
                            {isCourse ? 'Chứng chỉ Học phần' : 'Chứng chỉ PCAP Module'}
                        </div>
                        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 2 }}>
                            {isCourse ? courseName : `Module ${moduleNumber}: ${moduleName}`}
                        </div>
                    </div>
                </div>

                <Tag
                    color={isActive ? 'success' : 'error'}
                    icon={<CheckCircleOutlined />}
                    style={{ borderRadius: 50, fontWeight: 700 }}
                >
                    {isActive ? 'Đang hiệu lực' : 'Đã thu hồi'}
                </Tag>
            </div>

            {/* Body */}
            <div style={{ padding: '20px 24px' }}>
                {/* Student info */}
                <div style={{ marginBottom: 16 }}>
                    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>
                        Học viên
                    </Text>
                    <Title level={5} style={{ margin: 0, color: '#1e293b' }}>
                        {studentName}
                    </Title>
                </div>

                {/* Course/Module info */}
                <div style={{
                    background: '#f8fafc',
                    borderRadius: 12,
                    padding: '14px 16px',
                    marginBottom: 16,
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        {isCourse ? (
                            <BookOutlined style={{ color: '#3b82f6' }} />
                        ) : (
                            <CodeOutlined style={{ color: '#8b5cf6' }} />
                        )}
                        <Text strong style={{ color: '#1e293b' }}>
                            {isCourse ? 'Học phần' : 'PCAP Module'}
                        </Text>
                    </div>
                    <Text style={{ fontSize: 14, color: '#334155' }}>
                        {isCourse ? (
                            <>
                                {courseName}
                                {hocPhan && <span style={{ color: '#64748b' }}> · HP {hocPhan}</span>}
                            </>
                        ) : (
                            `Module ${moduleNumber}: ${moduleName}`
                        )}
                    </Text>
                </div>

                {/* Dates */}
                <div style={{ display: 'flex', gap: 24, marginBottom: 16 }}>
                    <div>
                        <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                            <CalendarOutlined style={{ marginRight: 4 }} />
                            Ngày hoàn thành
                        </Text>
                        <Text style={{ fontWeight: 600, color: '#1e293b' }}>
                            {issuedDate}
                        </Text>
                    </div>
                </div>

                {/* Certificate code */}
                <div style={{
                    background: '#fff8e7',
                    border: '1px solid #c9a227',
                    borderRadius: 8,
                    padding: '10px 14px',
                    marginBottom: showActions ? 16 : 0,
                }}>
                    <Text type="secondary" style={{ fontSize: 11, display: 'block', marginBottom: 2 }}>
                        Mã xác thực
                    </Text>
                    <Text strong style={{
                        fontFamily: 'monospace',
                        fontSize: 13,
                        color: '#1e3a5f',
                        letterSpacing: 1,
                    }}>
                        {certCode}
                    </Text>
                </div>

                {/* Actions */}
                {showActions && isActive && (
                    <Space size={8} wrap>
                        {imageUrl && (
                            <Button
                                icon={<EyeOutlined />}
                                onClick={() => onPreview?.(certificate)}
                                style={{
                                    borderRadius: 10,
                                    background: '#eff6ff',
                                    border: 'none',
                                    color: '#3b82f6',
                                    fontWeight: 700,
                                }}
                            >
                                Xem ảnh
                            </Button>
                        )}
                        <Button
                            icon={<DownloadOutlined />}
                            onClick={() => onDownload?.(certificate)}
                            style={{
                                borderRadius: 10,
                                background: '#ecfdf5',
                                border: 'none',
                                color: '#059669',
                                fontWeight: 700,
                            }}
                        >
                            Tải ảnh
                        </Button>
                        <Tooltip title="Sao chép link xác thực">
                            <Button
                                icon={<LinkOutlined />}
                                onClick={() => onCopyLink?.(certCode)}
                                style={{
                                    borderRadius: 10,
                                    background: '#f5f3ff',
                                    border: 'none',
                                    color: '#7c3aed',
                                    fontWeight: 700,
                                }}
                            >
                                Copy link
                            </Button>
                        </Tooltip>
                    </Space>
                )}
            </div>
        </Card>
    );
};

export default CertificateCard;
