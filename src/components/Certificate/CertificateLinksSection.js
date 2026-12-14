/**
 * CertificateLinksSection
 * Component hiển thị certificates trong báo cáo học tập định kỳ
 * Hiển thị dưới dạng link ảnh, không embed PDF
 */

import React, { useState, useEffect } from 'react';
import { Typography, Spin, Tag, Button, Tooltip, Space } from 'antd';
import { FileImageOutlined } from '@ant-design/icons';
import { SafetyCertificateOutlined, LinkOutlined } from '../../theme/outlinedIcons';
import { listStudentCertificates } from '../../services/firebase/studentCertificates';

const { Text } = Typography;

/**
 * CertificateLinksSection
 * Hiển thị certificates của 1 học sinh trong báo cáo
 *
 * @param {string} studentId - ID của học sinh
 * @param {string} studentName - Tên học sinh
 */
const CertificateLinksSection = ({ studentId, studentName }) => {
    const [certificates, setCertificates] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!studentId) {
            setLoading(false);
            return;
        }

        const fetchCertificates = async () => {
            setLoading(true);
            try {
                setCertificates(await listStudentCertificates(studentId));
            } catch (error) {
                console.error('Error fetching certificates:', error);
                setCertificates([]);
            } finally {
                setLoading(false);
            }
        };

        fetchCertificates();
    }, [studentId]);

    if (loading) {
        return (
            <div style={{ textAlign: 'center', padding: 20 }}>
                <Spin size="small" />
            </div>
        );
    }

    if (certificates.length === 0) {
        return null; // Không hiển thị gì nếu không có certificate
    }

    return (
        <div style={{
            marginTop: 24,
            padding: '16px 20px',
            background: '#f8fafc',
            borderRadius: 12,
            border: '1px solid #e2e8f0',
        }}>
            {/* Header */}
            <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginBottom: 16,
            }}>
                <SafetyCertificateOutlined style={{ fontSize: 18, color: '#f59e0b' }} />
                <Text strong style={{ fontSize: 14, color: '#1e293b' }}>
                    Chứng chỉ đã đạt được
                </Text>
                <Tag color="gold" style={{ borderRadius: 50 }}>
                    {certificates.length}
                </Tag>
            </div>

            {/* Certificate list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {certificates.map(cert => {
                    const isCourse = cert.type === 'course';
                    const verifyUrl = `${window.location.origin}/p/cert/${cert.certCode}`;

                    return (
                        <div
                            key={cert.id}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '12px 16px',
                                background: '#fff',
                                borderRadius: 10,
                                border: '1px solid #e2e8f0',
                                flexWrap: 'wrap',
                                gap: 12,
                            }}
                        >
                            {/* Certificate info */}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                <div style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 8,
                                    background: isCourse
                                        ? 'linear-gradient(135deg, #3b82f6, #6366f1)'
                                        : 'linear-gradient(135deg, #8b5cf6, #7c3aed)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}>
                                    <SafetyCertificateOutlined style={{ fontSize: 16, color: '#fff' }} />
                                </div>
                                <div>
                                    <Text strong style={{ fontSize: 13, color: '#1e293b', display: 'block' }}>
                                        {isCourse
                                            ? `Hoàn thành: ${cert.courseName}`
                                            : `PCAP Module ${cert.moduleNumber}: ${cert.moduleName}`}
                                    </Text>
                                    <Text type="secondary" style={{ fontSize: 11 }}>
                                        Mã: <code style={{ color: '#1e3a5f', fontFamily: 'monospace' }}>{cert.certCode}</code>
                                    </Text>
                                </div>
                            </div>

                            {/* Actions */}
                            <Space size={8}>
                                <Tooltip title="Xem chứng chỉ">
                                    <Button
                                        size="small"
                                        icon={<FileImageOutlined />}
                                        onClick={() => window.open(verifyUrl, '_blank')}
                                        style={{
                                            borderRadius: 8,
                                            background: '#eff6ff',
                                            border: 'none',
                                            color: '#3b82f6',
                                        }}
                                    >
                                        Xem ảnh
                                    </Button>
                                </Tooltip>
                                <Tooltip title="Copy link xác thực">
                                    <Button
                                        size="small"
                                        icon={<LinkOutlined />}
                                        onClick={() => {
                                            navigator.clipboard.writeText(verifyUrl);
                                        }}
                                        style={{
                                            borderRadius: 8,
                                            background: '#f5f3ff',
                                            border: 'none',
                                            color: '#7c3aed',
                                        }}
                                    >
                                        Copy link
                                    </Button>
                                </Tooltip>
                            </Space>
                        </div>
                    );
                })}
            </div>

            {/* Note */}
            <Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 12 }}>
                 Chứng chỉ được tự động cấp khi học sinh hoàn thành đủ điều kiện
            </Text>
        </div>
    );
};

export default CertificateLinksSection;
