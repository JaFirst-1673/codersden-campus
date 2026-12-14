import React, { useId } from 'react';
import { SC, SC_THEME_CSS } from '../../config/studentCareTheme';
import { MessageOutlined } from '../../theme/outlinedIcons';
import ContentArt from './ContentArt';
import CaseToolbar from './CaseToolbar';
import { STATUS, normalizeStatus } from '../../config/caseConfig';

export function CaseStatusBadge({ status }) {
    const state = STATUS[normalizeStatus(status)];
    return <span style={{
        display: 'inline-flex', alignItems: 'center', gap: 6,
        padding: '5px 13px', borderRadius: 16, fontSize: 11, fontWeight: 700,
        background: state.bg, color: state.color, border: `1px solid ${state.dot}33`,
    }}>
        <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: state.dot, flexShrink: 0 }} />
        {state.label}
    </span>;
}

export function CaseWorkspace({ toolbar, children }) {
    return <div className="sc-wrapper sc-fade cd-case-detail">
        <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS }} />
        <div className="cd-support-thread cd-information-panel sc-glass">
            {toolbar}
            {children}
        </div>
    </div>;
}

export function CaseField({ label, children, wide }) {
    return <div className={wide ? 'cd-case-field cd-case-field--wide' : 'cd-case-field'}>
        <dt>{label}</dt><dd>{children}</dd>
    </div>;
}

export function CaseColumns({ information, journal, composer, journalRef, journalTitle = 'Nhật ký hỗ trợ', count }) {
    const id = useId();
    return <div className="cd-case-columns">
        <section className="cd-case-info" aria-labelledby={id + '-info'}>
            <h2 id={id + '-info'} className="cd-case-section-heading"><ContentArt name="report" /> Thông tin</h2>
            <div className="cd-case-info-body sc-scrollbar">{information}</div>
        </section>
        <section className="cd-case-journal" aria-labelledby={id + '-journal'}>
            <h2 id={id + '-journal'} className="cd-case-section-heading">
                <MessageOutlined aria-hidden="true" style={{ color: SC.primary, fontSize: 14 }} />
                {journalTitle}
                {count != null && <span style={{ fontSize: 11, background: SC.primaryBg, color: SC.primary, borderRadius: 10, padding: '1px 8px', fontWeight: 700 }}>{count}</span>}
            </h2>
            <div ref={journalRef} className="cd-case-journal-log sc-scrollbar">{journal}</div>
            {composer && <div className="cd-case-composer-form">{composer}</div>}
        </section>
    </div>;
}

export function RequestWorkspace({ title, icon, code, onBack, actions, fields, information, journal, composer, journalTitle }) {
    return <CaseWorkspace toolbar={<CaseToolbar config={{ label: title, icon, color: SC.text }} code={code} onBack={onBack}>{actions}</CaseToolbar>}>
        <CaseColumns information={<>
            <dl className="cd-case-fields">{fields?.map(([label, value]) => <CaseField key={label} label={label}>{value ?? '—'}</CaseField>)}</dl>
            {information}
        </>} journal={journal} composer={composer} journalTitle={journalTitle || 'Nội dung và nhật ký'} />
    </CaseWorkspace>;
}
