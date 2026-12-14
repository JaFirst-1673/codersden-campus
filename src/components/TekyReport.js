import { studentScoreComponents } from '../utils/reportPresentation';
import { getGradeLabel } from '../utils/reportGrades';
import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import PublishedRichText from './PublishedRichText';
import PersonAvatar from './common/PersonAvatar';
import { palette } from '../theme/designSystem';
import { codersDenReportLogo, reportCredit, tekyLogo } from '../utils/tekyReportBrand';
import './tekyReport.css';

export { studentScoreComponents };

export function TekyReportHeader({ children }) {
    return <header className="teky-report-header">
        <div className="teky-report-header-inner">
            <div className="teky-report-brand">
                <img className="teky-report-platform-logo" src={codersDenReportLogo} width={660} height={220} alt="Coder’s Den" />
                <span><img className="teky-report-academy-logo" src={tekyLogo} width={293} height={100} alt="TEKY Academy" /></span>
            </div>
            {children && <div className="teky-report-actions">{children}</div>}
        </div>
    </header>;
}

export function TekyReportIntro({ title, name, photoURL, details, highlight }) {
    return <header className="teky-report-intro">
        <div className="teky-report-summary">
            <div className="teky-report-identity">
                <p>{title}</p>
                <div className="teky-report-name">
                    {photoURL && <PersonAvatar name={name} photoURL={photoURL} size={64} className="teky-report-portrait" />}
                    <h1>{name}</h1>
                </div>
            </div>
            {highlight && <dl className="teky-report-highlight">
                <dt>{highlight.label}</dt>
                <dd>{highlight.value} {highlight.unit && <small>{highlight.unit}</small>}</dd>
                {highlight.detail && <dd className="teky-report-highlight-note">{highlight.detail}</dd>}
            </dl>}
        </div>
        <dl className="teky-report-details">{details.filter(([, value]) => value != null && value !== '').map(([label, value]) =>
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        )}</dl>
    </header>;
}

export function TekyReportLayout({ intro, links, lead, aside, children }) {
    return <article className="teky-report-body">
        <TekyReportIntro {...intro} />
        {links?.length > 1 && <nav className="teky-report-nav" aria-label="Mục lục báo cáo">
            {links.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
        </nav>}
        <div className={aside ? 'teky-report-layout teky-report-layout-with-aside' : 'teky-report-layout'}>
            <div className="teky-report-lead">{lead}</div>
            {aside && <aside className="teky-report-aside" aria-label="Chỉ số học tập">{aside}</aside>}
            <div className="teky-report-story">{children}</div>
        </div>
        <TekyReportFooter />
    </article>;
}

export function TekyReportFooter() {
    return <footer className="teky-report-footer">
        <strong>TEKY Academy</strong>
        <span>{reportCredit}</span>
    </footer>;
}

export function TekyReportSection({ id, title, children, className = '' }) {
    return <section id={id} className={`teky-report-section ${className}`}>
        <h2>{title}</h2>
        {children}
    </section>;
}

const percent = (value) => value == null ? '—' : `${value}%`;

export function studentReportHighlight(summary) {
    if (summary?.gpa10 == null || summary.gpa10 === '—') return undefined;
    return {
        label: 'Điểm tổng kết',
        value: summary.gpa10,
        unit: '/ 10',
        detail: summary.letter && `Xếp loại ${summary.letter} · ${getGradeLabel(Number(summary.gpa10))}`,
    };
}

export function TekyReportScores({ summary, attendanceRate, absentCount, id }) {
    const scores = studentScoreComponents(summary);
    return <TekyReportSection id={id} title="Chỉ số học tập">
        <dl className="teky-report-metrics">
            <div><dt>Tỷ lệ tham gia</dt><dd>{percent(attendanceRate)}</dd></div>
            <div><dt>Số buổi vắng</dt><dd>{absentCount ?? '—'}</dd></div>
            {summary?.gpa4 != null && <div><dt>Điểm hệ 4</dt><dd>{summary.gpa4}</dd></div>}
        </dl>
        {scores.length > 0 && <>
            <h3>Thành phần điểm</h3>
            <dl className="teky-report-weights">
                {scores.map(({ name, weight, score }) => <div key={name}>
                    <dt>{name} <small>{weight}%</small></dt><dd>{score ?? '—'}</dd>
                </div>)}
            </dl>
        </>}
    </TekyReportSection>;
}

export function TekyReportFeedback({ id, title = 'Nhận xét của giáo viên', value, empty = 'Chưa có nhận xét cho kỳ này.' }) {
    return <TekyReportSection id={id} title={title} className="teky-report-feedback">
        {value ? <PublishedRichText value={value} /> : <p className="teky-report-empty">{empty}</p>}
    </TekyReportSection>;
}

export function TekyReportTrend({ id, records = [] }) {
    const points = records.map((item, index) => ({
        name: `B${item.buoi ?? index + 1}`,
        score: typeof item.score === 'number' ? item.score : null,
    }));
    if (!points.some(point => point.score != null)) return null;
    return <TekyReportSection id={id} title="Tiến độ điểm từng buổi">
        <div className="teky-report-chart">
            <ResponsiveContainer width="100%" height="100%">
                <LineChart data={points} margin={{ left: -12, right: 16, top: 10 }}>
                    <CartesianGrid stroke={palette.border} vertical={false} />
                    <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 10]} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={value => [value, 'Điểm']} />
                    <Line type="linear" dataKey="score" stroke={palette.primary} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
                </LineChart>
            </ResponsiveContainer>
        </div>
    </TekyReportSection>;
}
