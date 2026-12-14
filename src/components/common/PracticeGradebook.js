import React from 'react';
import { Tag } from 'antd';
import { Link } from 'react-router-dom';
import { FileTextOutlined, TrophyOutlined, TeamOutlined } from '../../theme/outlinedIcons';
import { GradebookTableSurface, ScorePill } from './GradebookPresentation';
import ContentEmpty from './ContentEmpty';

const workStates = {
    submitted: ['Chờ chấm', 'gold'],
    awaitingPublication: ['Chờ công bố', 'purple'],
    ready: ['Chưa nộp', 'default'],
    draft: ['Bản nháp', 'blue'],
    returned: ['Cần nộp lại', 'orange'],
    returnExpired: ['Hết hạn nộp lại', 'red'],
    overdue: ['Quá hạn', 'red'],
    upcoming: ['Chưa mở', 'default'],
    unscheduled: ['Chưa đặt giờ', 'default'],
    closed: ['Hết giờ vào thi', 'default'],
    unpublished: ['Chưa công bố điểm', 'default'],
    inProgress: ['Đang làm', 'blue'],
    pending: ['Chờ duyệt nộp bài', 'gold'],
    graded: ['Đã chấm', 'green'],
    exempt: ['Được miễn', 'default'],
};

export function GradebookWorkDetail({ title, rows, showModule, exam = false }) {
    const Icon = exam ? TrophyOutlined : FileTextOutlined;
    return <section className="gb-work-detail" data-kind={exam ? 'exam' : 'assignment'} aria-label={title}>
        <h3><Icon aria-hidden="true" />{title}</h3>
        {rows.length ? <ul>{rows.map(({ work, score, status }, index) => {
            const [label, color] = workStates[status] || ['Chưa có điểm', 'default'];
            return <li key={work.key}>
                <div className="gb-work-detail-name">
                    <strong className="gb-work-detail-title">{work.title || title}</strong>
                    {showModule && work.hocPhan != null && work.hocPhan !== '' && <small>Học phần {work.hocPhan}{exam && ' · Lần ' + (index + 1)}</small>}
                </div>
                <div className="gb-work-detail-result">
                    <Tag color={color}>{label}</Tag>
                    {score != null && <ScorePill score={score} total={work.totalPoints} bold={exam} />}
                </div>
            </li>;
        })}</ul> : <p className="gb-work-detail-empty">{exam ? 'Chưa có bài thi' : 'Chưa có bài tập'}</p>}
    </section>;
}

export function PracticeGradebookHeader({ className, metrics }) {
    return <section className="gb-practice-header" aria-label="Tổng quan kết quả lớp">
        <div className="gb-practice-title">
            <h2>{className}</h2><Tag color="cyan">Chỉ giao bài tập</Tag>
        </div>
        <dl className="gb-practice-metrics">{metrics.map(({ label, value, detail, kind }) => (
            <div key={label} data-kind={kind}>
                <dt>{kind === 'exam' ? <TrophyOutlined /> : kind === 'assignment' ? <FileTextOutlined /> : <TeamOutlined />}{label}</dt>
                <dd>{value ?? '—'}</dd>
                {detail && <dd className="gb-practice-note">{detail}</dd>}
            </div>
        ))}</dl>
    </section>;
}

export function PracticeWorkResults({ rows, title, emptyText }) {
    return <GradebookTableSurface title={title}>
        {rows.length ? <ul className="gb-direct-results gb-practice-results">
            {rows.map(({ work, title, path, score, status }) => {
                const [label, color] = workStates[status] || ['Chưa có điểm', 'default'];
                return <li key={`${path}:${work.key}`}>
                    <div>
                        <Link to={`${path}?work=${encodeURIComponent(work.key)}`}>{title}</Link></div>
                    <span>{Number.isFinite(score) ? <ScorePill score={score} total={work.totalPoints} /> : <Tag color={color}>{label}</Tag>}</span>
                </li>;
            })}
        </ul> : <ContentEmpty compact description={emptyText} />}
    </GradebookTableSurface>;
}
