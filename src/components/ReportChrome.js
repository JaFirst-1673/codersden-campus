import React from 'react';
import BrandLogo from './BrandLogo';

export function ReportBrand() {
    return <span className="report-brand"><BrandLogo /></span>;
}

export function ReportIcon({ icon: Icon, tone, className = '' }) {
    return <span className={`report-icon-tile ${className}`} data-tone={tone} aria-hidden="true">
        <Icon />
    </span>;
}
