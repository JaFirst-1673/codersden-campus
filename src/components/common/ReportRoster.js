import React from 'react';
import { TeamOutlined } from '../../theme/outlinedIcons';
import { ReportIcon } from '../ReportChrome';
import '../../styles/reportWorkspace.css';

export default function ReportRoster({ title = 'Học viên', actions, filters, children }) {
    return <section className="report-surface">
        <div className="report-section-heading">
            <div className="report-title-group"><ReportIcon icon={TeamOutlined} /><h2>{title}</h2></div>
            {actions}
        </div>
        {filters && <div className="report-filters">{filters}</div>}
        {children}
    </section>;
}
