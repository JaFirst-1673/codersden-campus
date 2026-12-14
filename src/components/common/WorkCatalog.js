import React from 'react';
import './workCatalog.css';

export default function WorkCatalog({ label, count, total, stats, actions, view, children }) {
    return <section className="work-catalog-bar cd-stable-search" aria-label={label}>
        <div className="work-catalog-toolbar">
            <dl className="work-catalog-stats" aria-label="Tổng quan">
                {stats.map(({ label, value, tone }) => <div key={label} data-tone={tone}>
                    <dt>{label}</dt><dd>{value}</dd>
                </div>)}
            </dl>
            {actions && <div className="work-catalog-actions">{actions}</div>}
        </div>
        <div className="work-catalog-filters">{children}</div>
        <div className="work-catalog-results">
            <span role="status">Hiển thị {count}/{total} {label}</span>
            {view}
        </div>
    </section>;
}

const formatTones = {
    mc: 'teal',
    essay: 'violet',
    code: 'blue',
    file_link: 'coral',
    file_upload: 'coral',
    hkico: 'amber',
};

const formatTone = format => formatTones[format] || (format?.includes('_') ? 'indigo' : 'neutral');

export function WorkCatalogFormat({ format, children }) {
    return <span className="work-catalog-format" data-tone={formatTone(format)}>{children}</span>;
}

export function WorkCatalogRecipient({ name, individual }) {
    if (!individual) return <span className="work-catalog-class">{name}</span>;
    return <div className="work-catalog-recipient">
        <span>{name}</span>
        <span className="work-catalog-private" data-tone="pink">Giao riêng</span>
    </div>;
}

export function WorkCatalogTitle({ title, icon, format, onPreview, children }) {
    return <div className="work-catalog-title">
        <span className="work-catalog-icon" data-tone={formatTone(format)} aria-hidden="true">{icon}</span>
        <div>
            <button type="button" className="work-catalog-title-link" onClick={onPreview}
                aria-label={`Xem trước ${title}`}>{title}</button>
            {children && <div className="work-catalog-meta">{children}</div>}
        </div>
    </div>;
}
