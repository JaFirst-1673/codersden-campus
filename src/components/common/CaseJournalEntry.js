import React from 'react';
import { Tooltip  } from 'antd';
import Avatar from './CampusAvatar';
import { CheckCircleOutlined } from '@ant-design/icons';
import { fmt, fromNow, LOG_KIND_ICONS } from '../../config/caseConfig';
import { sanitizeRichHtml } from '../../utils/sanitizeRichHtml';
import { palette } from '../../theme/designSystem';

const T = { faint: '#9ca3af', accent: '#875bf7', text: palette.text };

export default function CaseJournalEntry({ log, photoURL, plain = false, isOwn }) {
    const isStudent = !!log.isStudentResponse;
    const alignRight = isOwn ?? isStudent;
    const note = plain ? { className: 'cd-preserve-lines', children: log.note }
        : { dangerouslySetInnerHTML: { __html: sanitizeRichHtml(log.note) } };

    // Log hệ thống (đổi trạng thái / sửa nội dung / nhận xử lý) — hiển thị dạng
    // dòng nhật ký gọn ở giữa, giống audit trail của Odoo, không phải bong bóng chat.
    if (log.isSystemLog) {
        const KindIcon = LOG_KIND_ICONS[log.kind] || CheckCircleOutlined;
        return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '10px 0', fontSize: 11.5, color: T.faint }}>
                <div style={{ flex: 1, height: 1, background: '#f1f5f9' }} />
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, overflowWrap: 'anywhere' }}>
                    <KindIcon style={{ fontSize: 11, color: T.accent }} />
                    <span {...note} />
                </span>
                <Tooltip title={fmt(log.createdAt)}><span style={{ flexShrink: 0 }}>· {fromNow(log.createdAt)}</span></Tooltip>
                <div style={{ flex: 1, height: 1, background: '#f1f5f9' }} />
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexDirection: alignRight ? 'row-reverse' : 'row', alignItems: 'flex-start' }}>
            <Avatar size={32} src={photoURL || undefined} style={{ background: isStudent ? 'linear-gradient(135deg,#bbf7d0,#86efac)' : 'linear-gradient(135deg,#ddd6fe,#c4b5fd)', color: isStudent ? '#065f46' : '#5b21b6', fontSize: 12, fontWeight: 700, flexShrink: 0, boxShadow: '0 0 0 2px #fff, 0 0 0 3px ' + (isStudent ? '#dcfce7' : '#ede9fe') }}>
                {(log.createdBy || '?')[0]}
            </Avatar>
            <div style={{ maxWidth: '75%' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'baseline', marginBottom: 4, justifyContent: alignRight ? 'flex-end' : 'flex-start' }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: isStudent ? '#059669' : '#5b21b6' }}>{isOwn ? 'Bạn' : log.createdBy}</span>
                    <Tooltip title={fmt(log.createdAt)}><span style={{ fontSize: 11, color: T.faint, cursor: 'default' }}>{fromNow(log.createdAt)}</span></Tooltip>
                    {isStudent && <span style={{ fontSize: 10, background: '#dcfce7', color: '#059669', borderRadius: 10, padding: '1px 6px', fontWeight: 700 }}>{log.responderRole === 'parent' ? 'Phụ huynh' : 'Học sinh'}</span>}
                </div>
                <div style={{
                    padding: '11px 15px', borderRadius: alignRight ? '16px 4px 16px 16px' : '4px 16px 16px 16px',
                    background: isStudent ? 'linear-gradient(135deg,#f0fdf4,#ecfdf5)' : 'linear-gradient(135deg,#f5f3ff,#faf5ff)',
                    border: `1px solid ${isStudent ? '#a7f3d0' : '#ddd6fe'}`, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))",
                    fontSize: 13.5, lineHeight: 1.7, color: T.text,
                }} {...note} />
            </div>
        </div>
    );
}

