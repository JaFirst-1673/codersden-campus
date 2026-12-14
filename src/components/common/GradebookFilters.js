import React from 'react';
import ContentArt from './ContentArt';

export default function GradebookFilters({ children, title, showModule = true }) {
    return <section className="cd-control-panel liquid-glass gb-filter cd-gradebook-filters">
        <h2 className="cd-content-heading cd-admin-section-heading"><ContentArt name="grades" /> {title || (showModule ? 'Chọn lớp và học phần' : 'Chọn lớp')}</h2>
        <div className="cd-gradebook-filter-fields">{children}</div>
    </section>;
}
