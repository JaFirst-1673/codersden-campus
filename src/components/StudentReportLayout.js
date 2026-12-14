import React, { useRef, useState } from 'react';
import { getGradeLabel } from '../utils/reportGrades';
import { hasMark, mark, meterColor, studentScoreComponents, reportProgress } from '../utils/reportPresentation';
import { TekyReportSection, TekyReportFooter } from './TekyReport';
import PersonAvatar from './common/PersonAvatar';
import art from '../assets/reportWindow.svg';
import './studentReportLayout.css';

export default function StudentReportLayout({ name, photoURL, subject, classroom, moduleNumber, byline, summary, grades = [],
    records = [], attendance = true, feedback, work, history, signature, status, canSign }) {
    const [tab, setTab] = useState(() => {
        const hash = window.location.hash;
        if (work && /^#report-(grades|project)/.test(hash)) return 1;
        if (history && /^#report-(learning|history|trend|analysis)/.test(hash)) return 2;
        return 0;
    });
    const scores = attendance ? studentScoreComponents(summary) : [];
    const { rows, comparison } = reportProgress(records, grades, summary, attendance);
    const total = summary?.gpa10;
    const overview = <div className="sr-grid">
        <TekyReportSection id="report-feedback" title="Nhận xét của giáo viên">
            {byline && <div className="sr-byline">{byline}</div>}
            <div className="sr-review">{feedback || 'Giáo viên chưa công bố nhận xét cho kỳ này.'}</div>
        </TekyReportSection>
        <TekyReportSection title="Tiến độ học tập">
            {rows.map(([label, value]) => <div className="sr-row" key={label}>{label}<b>{value}</b></div>)}
            {!rows.length && <span>Chưa có dữ liệu học tập.</span>}
            {attendance && summary?.gpa4 != null && <div className="sr-row">Điểm hệ 4<b>{mark(summary.gpa4)} {summary.letter}</b></div>}
            {comparison && <div className="sr-comparison"><strong>Kết quả hai lần kiểm tra</strong><div>{comparison}</div></div>}
        </TekyReportSection>
    </div>;
    const menu = useRef(null);
    const tabs = [
        ['Tổng quan', overview],
        ['Bài làm & đồ án', work],
        [records.length ? records.length + ' buổi học' : 'Nội dung học', history],
    ].map(([title, content], id) => ({ title, content, id })).filter(item => item.content);
    const current = Math.max(0, tabs.findIndex(item => item.id === tab));
    const next = tabs[current + 1];
    const openNext = () => {
        setTab(next.id);
        menu.current.querySelectorAll('button')[current + 1].focus({ preventScroll: true });
        menu.current.scrollIntoView({ block: 'start' });
    };
    return <article className="teky-report-body sr">
        <div className="sr-top">
            <span>Báo cáo học phần</span>
            {status && (canSign ? <button type="button" onClick={() => {
                const area = document.getElementById('preview-signatures');
                area?.scrollIntoView({ block: 'center' });
                area?.querySelector('input')?.focus({ preventScroll:true });
            }}>Đọc và xác nhận ↓</button> : <strong>{status}</strong>)}
        </div>
        <div className="sr-hero">
            <div className="sr-student">
                {photoURL && <PersonAvatar name={name} photoURL={photoURL} size={84} className="sr-avatar" />}
                <div><strong>Báo cáo học phần {moduleNumber}</strong>
                <h1>{name}</h1><b>{subject}</b><div>Lớp {classroom}</div></div>
            </div>
            {!photoURL && <img src={art} alt="" />}
            {attendance && <div className="sr-total"><span>Điểm cuối học phần</span>
                <div><b>{mark(total)}</b> / 10</div>
                {hasMark(total) && <strong>Học lực {getGradeLabel(Number(total))}</strong>}
            </div>}
        </div>
        {scores.length > 0 && <div className="sr-scores" id="report-scores">
            {scores.map(({name: label, weight, score}) => <div key={label}>
                <div className="sr-row"><strong>{label}</strong><span>{weight}%</span></div>
                <b>{mark(score)}</b>
                <div className="sr-meter"><div style={{ width: (hasMark(score) ? Math.min(100, Math.max(0, score * 10)) : 0) + '%', background: meterColor(label) }} /></div>
            </div>)}
        </div>}
        {tabs.length > 1 && <div className="sr-menu" ref={menu}>
            <div className="sr-row">
                <strong>Báo cáo gồm {tabs.length} phần</strong>
                <span aria-live="polite">Đang xem {current + 1}/{tabs.length}</span>
            </div>
            <p>Chọn từng phần bên dưới để xem chi tiết.</p>
            <nav aria-label="Nội dung báo cáo">
                {tabs.map(({ title, id }, i) => (
                    <button type="button" key={id} aria-pressed={current === i} onClick={() => setTab(id)}>
                        <span>{i + 1}</span>{title}
                    </button>
                ))}
            </nav>
        </div>}
        {tabs.map(({ id, content }, i) => <div key={id} className="sr-panel" hidden={current !== i}>{content}</div>)}
        {next && <button type="button" className="sr-next" onClick={openNext}>
            Xem tiếp phần {current + 2} · {next.title} →
        </button>}
        {signature}
        <TekyReportFooter />
    </article>;
}
