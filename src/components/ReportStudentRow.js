import React from 'react';

import Avatar from './common/CampusAvatar';
import { AuditOutlined, ClockCircleOutlined, FormOutlined } from '../theme/outlinedIcons';
import '../styles/reportWorkspace.css';

export const studentStatusLabels = { published: 'Đã công bố', draft: 'Bản nháp', missing: 'Chưa viết' };

export function ReportStudentIdentity({ name, email, photo }) {
    return <div className="report-identity">
        <Avatar src={photo} className="report-avatar">{name?.[0]?.toUpperCase()}</Avatar>
        <div><h3>{name}</h3>{email && <p>{email}</p>}</div>
    </div>;
}

export function ReportPublicationStatus({ status }) {
    const Icon = status === 'published' ? AuditOutlined : status === 'draft' ? FormOutlined : ClockCircleOutlined;
    return <span className="report-state" data-state={status}><Icon aria-hidden="true" />{studentStatusLabels[status]}</span>;
}

export default function ReportStudentRow({ name, email, photo, status, children }) {
    return <li className="report-student-row">
        <ReportStudentIdentity name={name} email={email} photo={photo} />
        <ReportPublicationStatus status={status} />
        <div className="report-actions">{children}</div>
    </li>;
}
