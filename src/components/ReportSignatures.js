import React from 'react';
import { Alert, Button, Checkbox, Spin } from 'antd';
import { AuditOutlined } from '../theme/outlinedIcons';
import { TekyReportSection } from './TekyReport';
import { reportSignatureDate } from '../utils/reportSignatureDate';
import '../styles/reportSignatures.css';

export default function ReportSignatures({ signature, teacherSigned, publisherName, publishedAt, canSign, signing,
    confirmed, onConfirm, onSign, error, loading }) {
    return <TekyReportSection id="preview-signatures" title="Phát hành và xác nhận">
        <div className="report-signatures">
            <div className="report-signature">
                <h3>Học sinh</h3>
                {signature?.automatic ? <>
                    <strong>Hệ thống tự xác nhận</strong>
                    <span>Báo cáo này không yêu cầu học sinh xác nhận.</span>
                </> : signature ? <>
                    <strong>{signature.name}</strong>
                    <span>Đã xác nhận việc đọc báo cáo</span>
                    <time>{reportSignatureDate(signature.signedAt)}</time>
                </> : loading ? <Spin size="small" aria-label="Đang tải xác nhận" />
                    : <span>{error ? 'Chưa tải được trạng thái xác nhận' : 'Chưa xác nhận'}</span>}
            </div>
            <div className={teacherSigned ? 'report-signature report-issuer' : 'report-signature'}>
                <h3>{teacherSigned ? 'Giáo viên ký phát hành' : 'Người phát hành'}</h3>
                <strong>{publisherName?.trim() || 'Chưa ghi nhận tên'}</strong>
                <span>{teacherSigned ? 'Đã ký phát hành trên Coder’s Den' : 'Đã phát hành báo cáo'}</span>
                {publishedAt && <time>{reportSignatureDate(publishedAt)}</time>}
            </div>
        </div>
        {error && <Alert type="warning" showIcon message={error} />}
        {canSign && !signature && !loading && !error && <div className="report-signature-actions">
            <Checkbox checked={confirmed} disabled={signing} onChange={event => onConfirm(event.target.checked)}>
                Tôi xác nhận đã đọc báo cáo học phần này.
            </Checkbox>
            <Button type="primary" icon={<AuditOutlined aria-hidden="true" />} disabled={!confirmed} loading={signing} onClick={onSign}>
                Xác nhận đã đọc
            </Button>
        </div>}
    </TekyReportSection>;
}
