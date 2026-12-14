import React, { useId } from 'react';
import { Button } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import '../../styles/attendanceWorkspace.css';

export default function AttendanceHeader({ title, details, onBack, busy, stats, actions, headingId }) {
    const id = useId();
    return <header className="cd-attendance-header">
        <Button type="text" icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={onBack} disabled={busy}>Quay lại</Button>
        <div className="cd-attendance-heading">
            <h1 id={headingId || id}>{title}</h1>
            {details && <p>{details}</p>}
        </div>
        {!!stats?.length && <dl className="cd-attendance-stats">
            {stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        {actions}
    </header>;
}
