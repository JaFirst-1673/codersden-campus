import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
/* --- File: src/components/NotificationPopupModal.js ---
   Modal popup thông báo bắt buộc - chặn mọi thao tác cho đến khi xác nhận
*/
import React, { useState } from 'react';
import { Modal, Button, Typography, Tag } from 'antd';
import { ExclamationCircleOutlined, CheckCircleOutlined } from '@ant-design/icons';
import {
    AlertOutlined, FileTextOutlined, TrophyOutlined, MailOutlined, BellOutlined, ClockCircleOutlined,
    UserOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { doc, updateDoc } from 'firebase/firestore';

const { Text } = Typography;

// ── Màu sắc dịu nhẹ theo loại ──
const TYPE_CONFIG = {
    intervention: {
        color: '#a855f7',
        bg: '#f3e8ff',
        icon: <AlertOutlined />,
        label: 'Can thiệp học tập',
    },
    parent_call: {
        color: '#8b5cf6',
        bg: '#ede9fe',
        icon: <AlertOutlined />,
        label: 'Gọi điện phụ huynh',
    },
    meeting: {
        color: '#2563eb',
        bg: '#dbeafe',
        icon: <AlertOutlined />,
        label: 'Gặp trực tiếp',
    },
    tutoring: {
        color: '#059669',
        bg: '#dcfce7',
        icon: <AlertOutlined />,
        label: 'Phụ đạo',
    },
    warning: {
        color: '#ea580c',
        bg: '#fed7aa',
        icon: <ExclamationCircleOutlined />,
        label: 'Cảnh báo',
    },
    email: {
        color: '#0891b2',
        bg: '#cffafe',
        icon: <MailOutlined />,
        label: 'Email/Gửi thư',
    },
    other: {
        color: '#64748b',
        bg: '#f1f5f9',
        icon: <BellOutlined />,
        label: 'Khác',
    },
    risk: {
        color: '#ea580c',
        bg: '#fed7aa',
        icon: <ExclamationCircleOutlined />,
        label: 'Cảnh báo nguy cơ',
    },
    assignment: {
        color: '#059669',
        bg: '#bbf7d0',
        icon: <FileTextOutlined />,
        label: 'Bài tập mới',
    },
    grade: {
        color: '#059669',
        bg: '#bbf7d0',
        icon: <TrophyOutlined />,
        label: 'Kết quả học tập',
    },
    exam: {
        color: '#ca8a04',
        bg: '#fef08a',
        icon: <BellOutlined />,
        label: 'Thông tin thi',
    },
    alert: {
        color: '#ca8a04',
        bg: '#fef08a',
        icon: <ClockCircleOutlined />,
        label: 'Nhắc nhở',
    },
    system: {
        color: '#7c3aed',
        bg: '#ddd6fe',
        icon: <BellOutlined />,
        label: 'Thông báo hệ thống',
    },
    info: {
        color: '#0284c7',
        bg: '#bae6fd',
        icon: <MailOutlined />,
        label: 'Tin tức',
    },
};

// Helper để format ngày
const formatDate = (date) => {
    if (!date) return '';
    let d;
    if (date && typeof date === 'object' && date.toDate) {
        d = date.toDate();
    } else if (date && typeof date === 'object' && date.seconds) {
        d = new Date(date.seconds * 1000);
    } else {
        d = new Date(date);
    }
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

// Helper để format giờ
const formatTime = (date) => {
    if (!date) return '';
    let d;
    if (date && typeof date === 'object' && date.toDate) {
        d = date.toDate();
    } else if (date && typeof date === 'object' && date.seconds) {
        d = new Date(date.seconds * 1000);
    } else {
        d = new Date(date);
    }
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
};


export default function NotificationPopupModal({ notifications, onClose }) {
    const [confirming, setConfirming] = useState(false);
    // Realtime updates remove the acknowledged notification from this queue.
    const unreadInterventions = notifications.filter(n =>
        !n.isRead && (n.type === 'intervention' || n.type === 'risk')
    );
    const [currentNotif] = unreadInterventions;
    if (!currentNotif) return null;
    const config = TYPE_CONFIG[currentNotif?.caseType] || TYPE_CONFIG.intervention;
    const caseData = currentNotif?.caseData || {};

    // Render field value
    const renderFieldValue = (fieldName, fieldType) => {
        const value = caseData[fieldName];
        if (!value) return '—';

        if (fieldType === 'date') return formatDate(value);
        if (fieldType === 'time') return formatTime(value);
        if (fieldType === 'editor') return value;

        return value;
    };

    // Lấy fields theo caseType
    const getFieldsForCaseType = (caseType) => {
        const fieldsMap = {
            parent_call: [
                { name: 'callDate', label: 'Ngày gọi', type: 'date' },
                { name: 'caller', label: 'Người gọi' },
                { name: 'participant', label: 'Người tham dự' },
                { name: 'topic', label: 'Chủ đề' },
                { name: 'summary', label: 'Nội dung cuộc gọi', type: 'editor' },
                { name: 'agreements', label: 'Thỏa thuận đạt được', type: 'editor' },
            ],
            meeting: [
                { name: 'meetingDate', label: 'Ngày họp', type: 'date' },
                { name: 'location', label: 'Địa điểm' },
                { name: 'topic', label: 'Chủ đề' },
                { name: 'summary', label: 'Biên bản cuộc họp', type: 'editor' },
                { name: 'decisions', label: 'Quyết định đạt được', type: 'editor' },
            ],
            tutoring: [
                { name: 'tutorDate', label: 'Ngày phụ đạo', type: 'date' },
                { name: 'duration', label: 'Thời lượng' },
                { name: 'location', label: 'Địa điểm' },
                { name: 'tutor', label: 'Người phụ đạo' },
                { name: 'topics', label: 'Chủ đề ôn tập', type: 'editor' },
                { name: 'result', label: 'Kết quả', type: 'editor' },
            ],
            warning: [
                { name: 'warningType', label: 'Loại cảnh báo' },
                { name: 'violation', label: 'Vi phạm', type: 'editor' },
                { name: 'consequence', label: 'Hậu quả nếu tiếp tục', type: 'editor' },
                { name: 'promise', label: 'Lời hứa của HS', type: 'editor' },
                { name: 'witness', label: 'Người chứng' },
            ],
            email: [
                { name: 'sentDate', label: 'Ngày gửi', type: 'date' },
                { name: 'recipient', label: 'Người nhận' },
                { name: 'subject', label: 'Tiêu đề' },
                { name: 'summary', label: 'Nội dung', type: 'editor' },
            ],
            other: [
                { name: 'actionType', label: 'Loại hành động' },
                { name: 'description', label: 'Mô tả chi tiết', type: 'editor' },
                { name: 'result', label: 'Kết quả', type: 'editor' },
            ],
        };
        return fieldsMap[caseType] || [];
    };

    const fields = getFieldsForCaseType(currentNotif?.caseType);

    const handleConfirm = async () => {
        setConfirming(true);
        try {
            await updateDoc(doc(db, 'notifications', currentNotif.key), { isRead: true });
            if (unreadInterventions.length === 1) {
                onClose?.();
            }
        } catch (err) {
            console.error("Lỗi khi lưu phản hồi:", err);
            alert('Có lỗi xảy ra: ' + err.message);
        } finally {
            setConfirming(false);
        }
    };

    return (
        <>
            <style>{`
                @keyframes notifSlideUp {
                    from { opacity: 0; transform: translateY(20px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .notif-popup-wrapper {
                    animation: notifSlideUp 0.35s cubic-bezier(0.16, 1, 0.3, 1) both;
                }
                .notif-blocking-overlay {
                    position: fixed !important;
                    top: 0 !important;
                    left: 0 !important;
                    right: 0 !important;
                    bottom: 0 !important;
                    z-index: 99999 !important;
                    background: rgba(0, 0, 0, 0.5) !important;
                    backdrop-filter: blur(4px) !important;
                }
                .notif-popup-modal .ant-modal-content { border-radius: 16px !important; overflow: hidden; }
                @media (max-width: 768px) {
                    .notif-popup-modal.ant-modal { width: 92vw !important; max-width: 92vw !important; }
                }
            `}</style>

            <Modal
                open={true}
                footer={null}
                closable={false}
                width="50%"
                className="notif-popup-modal"
                centered
                maskClosable={false}
                keyboard={false}
                styles={{
                    mask: { pointerEvents: 'auto' },
                    content: { borderRadius: 16, overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,0.15)', pointerEvents: 'auto' }
                }}
            >
                <div className="notif-popup-wrapper" style={{ padding: '36px 36px 28px' }}>
                    {/* Header */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{
                                width: 48, height: 48, borderRadius: 10,
                                background: config.bg,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                color: config.color, fontSize: 22,
                            }}>
                                {config.icon}
                            </div>
                            <div>
                                <Tag style={{
                                    background: config.bg,
                                    color: config.color,
                                    border: 'none',
                                    borderRadius: 16,
                                    padding: '2px 10px',
                                    fontSize: 11,
                                    fontWeight: 600,
                                    marginBottom: 4,
                                }}>
                                    {config.label}
                                </Tag>
                                <div style={{ fontSize: 12, color: '#64748b' }}>
                                    <UserOutlined style={{ marginRight: 4 }} />
                                    {currentNotif?.senderName || 'Giáo viên'}
                                </div>
                            </div>
                        </div>
                        {unreadInterventions.length > 1 && (
                            <Tag style={{
                                background: '#f1f5f9',
                                color: '#64748b',
                                border: 'none',
                                borderRadius: 10,
                                fontSize: 12,
                            }}>
                                Còn {unreadInterventions.length} thông báo
                            </Tag>
                        )}
                    </div>

                    {/* Case Details Card */}
                    {fields.length > 0 && (
                        <div style={{
                            background: '#f8fafc',
                            borderRadius: 10,
                            padding: 18,
                            marginBottom: 16,
                            maxHeight: 380,
                            overflowY: 'auto',
                        }}>
                            {Object.keys(caseData).length === 0 ? (
                                <Text style={{ fontSize: 13, color: '#94a3b8', textAlign: 'center', display: 'block' }}>
                                    (Không có chi tiết - case cũ. Tạo case mới để xem đầy đủ thông tin)
                                </Text>
                            ) : (
                                fields.map((field) => {
                                    const value = caseData[field.name];
                                    return (
                                        <div key={field.name} style={{ marginBottom: field.type === 'editor' ? 12 : 8 }}>
                                            <Text style={{ fontSize: 11, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 2 }}>
                                                {field.label}
                                            </Text>
                                            {field.type === 'editor' ? (
                                                value ? (
                                                    <div
                                                        style={{ fontSize: 13, color: '#1e293b', lineHeight: 1.6 }}
                                                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(value) }}
                                                    />
                                                ) : (
                                                    <Text type="secondary">—</Text>
                                                )
                                            ) : (
                                                <Text strong style={{ fontSize: 13, color: '#1e293b' }}>
                                                    {renderFieldValue(field.name, field.type)}
                                                </Text>
                                            )}
                                            {field.name !== fields[fields.length - 1].name && (
                                                <div style={{ borderBottom: '1px dashed #e2e8f0', marginTop: 8 }} />
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    )}

                    {/* Button */}
                    <Button
                        type="primary"
                        block
                        size="large"
                        icon={<CheckCircleOutlined />}
                        loading={confirming}
                        onClick={handleConfirm}
                        style={{
                            height: 44,
                            borderRadius: 10,
                            background: config.color,
                            border: 'none',
                            fontWeight: 600,
                            fontSize: 14,
                            marginTop: 8,
                        }}
                    >
                        {unreadInterventions.length > 1 ? 'Đã đọc, tiếp theo' : 'Xác nhận đã đọc'}
                    </Button>
                </div>
            </Modal>
        </>
    );
}