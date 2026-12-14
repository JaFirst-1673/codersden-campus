import React from 'react';
import {
    CartesianGrid, Cell, Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis,
    Radar, RadarChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from 'recharts';
import { TekyReportSection } from './TekyReport';
import { palette } from '../theme/designSystem';

const chartColors = [palette.primary, '#0178a3', '#6d43c0', '#176b56', '#a15a20', '#a4445a'];

const bands = [
    { name: 'A', min: 8.5, color: '#176b56' },
    { name: 'B', min: 7, color: '#376f9f' },
    { name: 'C', min: 5.5, color: '#956822' },
    { name: 'D', min: 4, color: '#94553d' },
    { name: 'F', min: 0, color: '#a4445a' },
];

const attendanceStates = {
    present: { name: 'Có mặt', color: palette.success, type: 'success' },
    late: { name: 'Đi trễ', color: palette.warning, type: 'warning' },
    with_permission: { name: 'Vắng có phép', color: palette.info, type: 'processing' },
    absent: { name: 'Vắng', color: palette.error, type: 'error' },
};

export function reportAttendance(status) {
    const key = status === 'excused' ? 'with_permission' : status;
    return Object.hasOwn(attendanceStates, key) ? attendanceStates[key]
        : { name: 'Chưa điểm danh', color: palette.muted, type: 'default' };
}

function scoreValue(value, max = 10) {
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
    const score = Number(value);
    return Number.isFinite(score) && score >= 0 && score <= max ? score : null;
}

const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const knownScores = values => values.map(value => scoreValue(value)).filter(value => value != null);
const gradeBand = value => bands.find(band => value >= band.min);
const formatScore = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format;

function Figure({ title, children, wide = false }) {
    return <figure className={`teky-analysis-figure${wide ? ' teky-analysis-wide' : ''}`}>
        <figcaption>{title}</figcaption>
        {children}
    </figure>;
}

function Legend({ items, unit }) {
    return <ul className="teky-analysis-legend">{items.map(({ name, color, value }) =>
        <li key={name}><i style={{ backgroundColor: color }} /><span>{name}</span><strong>{value}{unit}</strong></li>
    )}</ul>;
}

function Donut({ title, items, main, detail }) {
    if (!items.length) return null;
    return <Figure title={title}>
        <div className="teky-analysis-donut">
            <div className="teky-analysis-ring">
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart><Pie data={items} dataKey="value" nameKey="name" outerRadius="95%" innerRadius="72%" stroke="none" isAnimationActive={false}>
                        {items.map(item => <Cell key={item.name} fill={item.color} />)}
                    </Pie></PieChart>
                </ResponsiveContainer>
                <div className="teky-analysis-ring-label"><strong>{main}</strong><span>{detail}</span></div>
            </div>
            <Legend items={items} />
        </div>
    </Figure>;
}

function ScoreProfile({ items, title }) {
    if (!items.length) return null;
    return <Figure title={title}>
        {items.length >= 3 && <div className="teky-analysis-plot teky-analysis-radar">
            <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={items} outerRadius="64%">
                    <PolarGrid stroke={palette.border} />
                    <PolarAngleAxis dataKey="name" tick={{ fontSize: 12, fill: palette.muted }} />
                    <PolarRadiusAxis domain={[0, 10]} ticks={[0, 5, 10]} tick={{ fontSize: 10 }} axisLine={false} />
                    <Radar dataKey="score" stroke={palette.primary} fill={palette.primary} fillOpacity={0.15} dot={{ r: 3 }} isAnimationActive={false} />
                </RadarChart>
            </ResponsiveContainer>
        </div>}
        <dl className="teky-analysis-scores">{items.map(({ name, score }) =>
            <div key={name}><dt>{name}</dt><dd>{formatScore(score)} <small>/ 10</small></dd></div>
        )}</dl>
    </Figure>;
}

function ScoreWeights({ components }) {
    if (!components.length) return null;
    const items = components.map(({ name, weight }, index) => ({ name, value: weight, color: chartColors[index] }));
    return <Figure title="Trọng số theo thành phần">
        <div className="teky-analysis-weight-line" aria-hidden="true">
            {items.map(({ name, color, value }) => <span key={name} style={{ flexGrow: value, backgroundColor: color }} />)}
        </div>
        <Legend items={items} unit="%" />
    </Figure>;
}

function ScoreMatrix({ items, title, label }) {
    if (!items.length) return null;
    return <Figure title={title} wide>
        <div className="teky-analysis-table-wrap">
            <table className="teky-analysis-table">
                <thead><tr><th scope="col">{label}</th>{bands.map(band => <th scope="col" key={band.name}>{band.name}</th>)}</tr></thead>
                <tbody>{items.map(({ name, score }, index) => {
                    const active = gradeBand(score);
                    return <tr key={index}><th scope="row">{name}</th>{bands.map(band =>
                        <td key={band.name}>{band === active
                            ? <strong style={{ backgroundColor: band.color }}>{formatScore(score)}</strong>
                            : <span aria-hidden="true">–</span>}</td>
                    )}</tr>;
                })}</tbody>
            </table>
        </div>
    </Figure>;
}

function CompetencyMap({ points }) {
    if (!points.length) return null;
    return <Figure title="Bản đồ năng lực">
        <p className="teky-analysis-caption">Trục ngang: điểm thi · Trục dọc: điểm bài tập và đồ án</p>
        <div className="teky-analysis-plot">
            <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ right: 12, bottom: 4 }}>
                    <CartesianGrid stroke={palette.border} />
                    <XAxis type="number" dataKey="theory" name="Điểm thi" domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} allowDataOverflow />
                    <YAxis type="number" dataKey="practice" name="Điểm thực hành" domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} allowDataOverflow width={34} />
                    <ReferenceLine x={5} stroke={palette.muted} strokeDasharray="4 3" />
                    <ReferenceLine y={5} stroke={palette.muted} strokeDasharray="4 3" />
                    <Tooltip formatter={(value, name) => [formatScore(value), name]} labelFormatter={(_, payload) => payload?.[0]?.payload?.name || ''} />
                    <Scatter data={points} fill={palette.primary} isAnimationActive={false} />
                </ScatterChart>
            </ResponsiveContainer>
        </div>
        {points.length === 1 && <p className="teky-analysis-caption">
            Điểm thi <strong>{formatScore(points[0].theory)}</strong> · Điểm thực hành <strong>{formatScore(points[0].practice)}</strong>
        </p>}
    </Figure>;
}

function AttendanceCharts({ records, rate }) {
    if (!records.length) return null;
    const sessions = records.map(record => ({ lesson: record.buoi, ...reportAttendance(record.attendance) }));
    const counts = new Map();
    sessions.forEach(({ name, color }) => counts.set(name, { name, color, value: (counts.get(name)?.value ?? 0) + 1 }));
    return <>
        <Donut title="Chuyên cần" items={[...counts.values()]} main={scoreValue(rate, 100) == null ? sessions.length : `${rate}%`}
            detail={scoreValue(rate, 100) == null ? 'buổi ghi nhận' : 'tỷ lệ tham gia'} />
        <Figure title="Điểm danh theo buổi" wide>
            <ol className="teky-analysis-timeline">{sessions.map(({ lesson, name, color }, index) =>
                <li key={index} aria-label={`Buổi ${lesson ?? index + 1}: ${name}`}>
                    <i style={{ backgroundColor: color }} /><strong>B{lesson ?? index + 1}</strong><span>{name}</span>
                </li>
            )}</ol>
        </Figure>
    </>;
}

export function StudentReportAnalysis({ components, records, attendanceRate }) {
    if (!components.length && !records.length) return null;
    const items = components.map(item => ({ ...item, score: scoreValue(item.score) })).filter(item => item.score != null);
    const theory = average(items.filter(item => item.group === 'theory').map(item => item.score));
    const practice = average(items.filter(item => item.group === 'practice').map(item => item.score));
    return <TekyReportSection id="report-analysis" title="Phân tích kết quả học tập">
        <div className="teky-analysis-grid">
            <ScoreProfile items={items} title="Năng lực theo thành phần điểm" />
            <CompetencyMap points={theory != null && practice != null ? [{ theory, practice }] : []} />
            <ScoreWeights components={components} />
            <AttendanceCharts records={records} rate={attendanceRate} />
            <ScoreMatrix items={items} title="Xếp loại theo thành phần" label="Thành phần" />
        </div>
    </TekyReportSection>;
}

export function ClassReportAnalysis({ students, hasExam2, isFinal }) {
    if (!students.length) return null;
    const hasAssignments = students.some(student => student.hasAsm);
    const exams = hasExam2 ? [['Thi lần 1', 'exam1'], ['Thi lần 2', 'exam2']] : [['Bài thi', 'exam1']];
    const components = [...(hasAssignments ? [['Bài tập', 'avgAsm']] : []), ...exams, ...(isFinal ? [['Đồ án', 'capstoneScore']] : [])];
    const profile = components.map(([name, key]) => ({ name, score: average(knownScores(students.map(student => student[key]))) }))
        .filter(({ score }) => score != null);
    const participation = average(students.map(student => scoreValue(student.attendanceRate, 100)).filter(value => value != null));
    if (participation != null) profile.unshift({ name: 'Chuyên cần', score: participation / 10 });
    const scored = students.map(student => ({ name: student.name || 'Học viên', score: scoreValue(student.gpa) })).filter(item => item.score != null);
    const distribution = bands.map(band => ({ ...band, value: scored.filter(item => gradeBand(item.score) === band).length })).filter(band => band.value > 0);
    const points = students.map(student => ({
        name: student.name,
        theory: average(knownScores(exams.map(([, key]) => student[key]))),
        practice: average(knownScores([student.hasAsm ? student.avgAsm : null, isFinal ? student.capstoneScore : null])),
    })).filter(point => point.theory != null && point.practice != null);

    return <TekyReportSection id="report-analysis" title="Phân tích kết quả của lớp">
        {profile.length || scored.length || points.length ? <div className="teky-analysis-grid">
            <Donut title="Phân bố xếp loại" items={distribution} main={scored.length} detail="học viên có điểm" />
            <ScoreProfile items={profile} title="Điểm trung bình theo thành phần" />
            <CompetencyMap points={points} />
            <ScoreMatrix items={scored} title="Xếp loại theo điểm tổng kết" label="Học viên" />
        </div> : <p className="teky-report-empty">Chưa có điểm để phân tích.</p>}
    </TekyReportSection>;
}
