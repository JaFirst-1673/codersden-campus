import { lazyWithRetry as lazy } from '../utils/loadChunk';
import { directStudentIds } from '../utils/workAudience';
import { EducationMailButton } from './EducationMail';
import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Grid, Input, Pagination, Spin, Table, Tooltip } from 'antd';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import moment from 'moment';
import { db } from '../firebaseConfig';
import useExamScheduleClock from '../hooks/useExamScheduleClock';
import { filterActiveStudentIds } from '../utils/studentStatus';
import { needsAssignmentGrading } from '../utils/workReview';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { BarChartOutlined, SearchOutlined, UploadOutlined } from '../theme/outlinedIcons';
import ContentEmpty from './common/ContentEmpty';
import { PersonLabel } from './common/PersonAvatar';
import FullscreenPanel from './FullscreenPanel';
import ScoreboardGradeButton, { useScoreboardGradingFocus } from './ScoreboardGradeButton';
import { gradeLetter, scoreNumber, ScoreboardHeader, ScoreboardMetrics, ScoreDistribution, ScoreStatus, ScoreValue } from './ScoreboardOverview';

const SubmissionGradingModal = lazy(() => import('./SubmissionGradingModal'));
const PAGE_SIZE = 20;
const analysisTabs = [
    ['distribution', 'Phân phối điểm'],
    ['grades', 'Xếp loại'],
    ['top', 'Top 5'],
];
const statusTabs = [
    ['all', 'Tất cả'], ['needsGrading', 'Chờ chấm'], ['graded', 'Đã chấm'], ['submitted', 'Đúng hạn'], ['late', 'Trễ hạn'], ['returned','Chờ nộp lại'], ['missing', 'Chưa nộp'],
];
const statusLabel = { graded: 'Đã chấm', submitted: 'Đúng hạn', late: 'Trễ hạn', returned: 'Chờ nộp lại', missing: 'Chưa nộp' };
const scoreOrder = (a, b) => (a.score ?? -1) - (b.score ?? -1);

function feedbackText(html) {
    if (!html) return '';
    const parsed = new DOMParser().parseFromString(sanitizeRichHtml(html), 'text/html');
    return parsed.body.textContent.trim();
}

function AssignmentScoreAnalysis({ rows, ranked, headingRef }) {
    const [tab, setTab] = useState('distribution');
    return <section className="exam-scores-panel exam-scores-analysis" aria-labelledby="assignment-score-analysis">
        <div className="exam-scores-panel-head">
            <h2 id="assignment-score-analysis" ref={headingRef} tabIndex={-1}>Phân tích kết quả</h2>
            <div className="exam-scores-filters assignment-score-analysis-tabs" role="group" aria-label="Cách xem phân tích">
                {analysisTabs.map(([key, label]) =>
                    <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
                )}
            </div>
        </div>
        <div className="exam-scores-distribution">
            {tab === 'distribution' && <ScoreDistribution rows={rows} />}
            {tab === 'grades' && <div className="assignment-score-grades">
                <ul aria-label="Số học viên theo xếp loại">
                    {['A', 'B', 'C', 'D', 'F'].map(letter => (
                        <li key={letter}><span className="exam-scores-grade" data-grade={letter}>{letter}</span>
                            <span>{ranked.filter(row => gradeLetter(row.pct) === letter).length} học viên</span></li>
                    ))}
                </ul>
                {ranked.length > 0 && <ul aria-label="Xếp loại theo học viên">
                    {ranked.map(row => (
                        <li key={row.key}><PersonLabel name={row.name} photoURL={row.avatar} /><ScoreValue row={row} /></li>
                    ))}
                </ul>}
            </div>}
            {tab === 'top' && (ranked.length ? <ol className="assignment-score-top">
                {ranked.slice(0, 5).map(row => (
                    <li key={row.key}><PersonLabel name={row.name} photoURL={row.avatar} /><ScoreValue row={row} /></li>
                ))}
            </ol> : <ContentEmpty compact description="Chưa có điểm để xếp hạng" />)}
        </div>
    </section>;
}

export default function AssignmentScoreboard({ open, onCancel, assignment, allUsers, allClasses, initialFilter = 'all' }) {
    const screens = Grid.useBreakpoint();
    const [page, setPage] = useState(1);
    const [gradingStudentId, setGradingStudentId] = useState(null);
    const [importGrades, setImportGrades] = useState(false);
    const { rememberGradingOrigin, restoreGradingOrigin } = useScoreboardGradingFocus();
    const analysisHeading = useRef(null);
    const [filterStatus, setFilterStatus] = useState(initialFilter);
    const [submissions, setSubmissions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [showInactive, setShowInactive] = useState(false);
    const assignmentId = assignment?.key;

    useEffect(() => {
        if (!open || !assignmentId) return;
        setLoading(true);
        setLoadError(false);
        const submissionsQuery = query(collection(db, 'submissions'), where('assignmentId', '==', assignmentId));
        return onSnapshot(submissionsQuery, snapshot => {
            setSubmissions(snapshot.docs.map(record => ({ key: record.id, ...record.data() })));
            setLoading(false);
        }, () => {
            setLoadError(true);
            setLoading(false);
        });
    }, [open, assignmentId]);

    const deadline = assignment?.dueDate;
    const scoreDeadlines = useMemo(() => [{ closesAt: deadline }], [deadline]);
    const now = useExamScheduleClock(scoreDeadlines);
    if (!open || !assignment) return null;

    const classInfo = allClasses.find(item => item.key === assignment.classId);
    const directIds = directStudentIds(assignment);
    const allStudentIds = directIds.length ? directIds : classInfo?.studentIds || [];
    const studentIds = filterActiveStudentIds(classInfo, allStudentIds, showInactive, assignment, 'assignment');
    const hiddenInactiveCount = allStudentIds.length - filterActiveStudentIds(classInfo, allStudentIds, false, assignment, 'assignment').length;
    const dueTime = deadline?.toDate?.() ?? (deadline ? new Date(deadline) : null);
    const totalPoints = assignment.totalPoints || 10;

    const rows = allUsers.filter(user => studentIds.includes(user.key)).map(student => {
        const sub = submissions.find(item => item.status !== 'draft' && (item.studentId === student.key || item.userId === student.key));
        const submittedAt = sub?.submittedAt ? moment(sub.submittedAt?.toDate?.() ?? sub.submittedAt) : null;
        const missed = !sub && dueTime != null && now >= dueTime;
        const status = !sub ? 'missing' : ['graded','returned'].includes(sub.status) ? sub.status
            : (sub.isLate ?? (dueTime && submittedAt?.isAfter(dueTime))) ? 'late' : 'submitted';
        const score = sub?.score ?? sub?.grade ?? (missed ? 0 : null);
        return {
            key: student.key, name: student.displayName || student.email || 'Học viên', avatar: student.photoURL,
            email: student.personalEmail || student.email || '', sub, submittedAt, score, totalPoints, missed,
            pct: score == null ? -1 : Math.round(Number(score) / totalPoints * 100),
            status, statusLabel: missed ? 'Không nộp' : statusLabel[status],
            comment: feedbackText(sub?.aiComment || sub?.teacherComment),
        };
    });
    const ranked = rows.filter(row => row.score != null).sort((a, b) => scoreOrder(b, a));
    ranked.forEach((row, index) => { row.rank = index + 1; });
    const total = rows.length;
    const submitted = rows.filter(row => row.sub && row.status !== 'returned').length;
    const counts = rows.reduce((result, row) => ({ ...result, [row.status]: (result[row.status] || 0) + 1 }), { all: total });
    counts.needsGrading = rows.filter(row => needsAssignmentGrading(row.sub)).length;
    const average = ranked.length ? ranked.reduce((sum, row) => sum + Number(row.score), 0) / ranked.length : null;
    const metrics = [
        { label: 'Đã nộp bài', value: submitted, unit: `/ ${total}`, detail: `${total ? Math.round(submitted / total * 100) : 0}% học viên` },
        { label: 'Đã chấm', value: counts.graded || 0, detail: 'bài tập' },
        { label: 'Điểm trung bình', value: average == null ? '—' : scoreNumber(average.toFixed(1)), unit: `/ ${totalPoints}`,
            detail: ranked.length ? `Thấp nhất ${scoreNumber(ranked.at(-1).score)} · Cao nhất ${scoreNumber(ranked[0].score)}` : 'Chưa có điểm' },
        { label: 'Tỷ lệ đạt', value: ranked.length ? `${Math.round(ranked.filter(row => row.pct >= 50).length / ranked.length * 100)}%` : '—',
            detail: 'Từ 50% tổng điểm' },
    ];
    const term = searchText.trim().toLocaleLowerCase('vi');
    const visible = rows.filter(row => (filterStatus === 'all' || row.status === filterStatus ||
        (filterStatus === 'needsGrading' && needsAssignmentGrading(row.sub))) &&
        (!term || row.name.toLocaleLowerCase('vi').includes(term) || row.email.toLocaleLowerCase('vi').includes(term)));
    const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / PAGE_SIZE)));
    const canGrade = row => row.sub && !['in_progress', 'preflight'].includes(row.sub.status);
    const gradeAction = row => canGrade(row) ? <ScoreboardGradeButton type="assignment" taskId={assignmentId}
        studentId={row.key} name={row.name} published={row.status === 'graded'}
        onClick={event => { rememberGradingOrigin(event); setGradingStudentId(row.key); }} /> : '—';
    const columns = [
        { title: 'Hạng', key: 'rank', width: 65, align: 'center', render: (_, row) => row.rank ?? '—' },
        {
            title: 'Học viên', key: 'name', width: '24%', sorter: (a,b) => a.name.localeCompare(b.name, 'vi'),
            render: (_, row) => <div className="exam-scores-person"><PersonLabel name={row.name} photoURL={row.avatar} size={36}>
                <strong>{row.name}</strong></PersonLabel></div>,
        },
        { title: 'Email', key: 'email', width: '19%', render: (_, row) => <span className="exam-scores-email">{row.email || '—'}</span> },
        { title: 'Điểm', key: 'score', width: 105, align: 'center', className: 'exam-scores-primary-column',
            sorter: scoreOrder, defaultSortOrder: 'descend', render: (_, row) => <ScoreValue row={row} /> },
        { title: 'Trạng thái', key: 'status', width: 106, render: (_, row) => <ScoreStatus row={row} /> },
        { title: 'Thời gian nộp', key: 'submittedAt', width: 130, render: (_, row) => <span className="exam-scores-date-part">
            {row.submittedAt?.isValid() ? row.submittedAt.format('HH:mm · DD/MM/YY') : '—'}</span> },
        { title: 'Nhận xét', key: 'comment', width: '15%', ellipsis: { showTitle: false },
            render: (_, row) => row.comment ? <Tooltip title={row.comment}>{row.comment}</Tooltip> : '—' },
        { title: 'Chấm bài', key: 'grading', width: 106, align: 'center', render: (_, row) => gradeAction(row) },
    ];
    const gradingOpen = Boolean(gradingStudentId) || importGrades;

    return <FullscreenPanel className="exam-scoreboard assignment-scoreboard" role="region" aria-label="Bảng điểm bài tập">
        {gradingOpen && <Suspense fallback={<Spin />}>
            <SubmissionGradingModal open embedded assignment={assignment} allUsers={allUsers} allClasses={allClasses}
                initialStudentId={gradingStudentId} initialBulk={importGrades} studentIds={importGrades ? undefined : studentIds}
                onCancel={() => { setGradingStudentId(null); setImportGrades(false); restoreGradingOrigin(); }} />
        </Suspense>}
        <div hidden={gradingOpen}>
            <ScoreboardHeader title={assignment.title} onBack={onCancel}>
            <EducationMailButton kind="assignmentGrade" resourceId={assignment.key}>Gửi email điểm</EducationMailButton>
                <Button className="exam-scores-export" aria-label="Nhập Excel" title="Nhập Excel" icon={<UploadOutlined />}
                    disabled={loading || loadError} onClick={event => { rememberGradingOrigin(event); setImportGrades(true); }}>
                    <span>Nhập Excel</span>
                </Button>
            </ScoreboardHeader>
            <main className="exam-scores-shell exam-scores-main">
                {loadError ? <Alert type="error" showIcon message="Chưa tải được bảng điểm. Quay lại rồi mở lại bảng điểm để thử lại." /> :
                    <Spin spinning={loading}>
                        <ScoreboardMetrics metrics={metrics} />
                        <div className="exam-scores-workspace">
                            <section className="exam-scores-panel" aria-labelledby="assignment-score-list">
                                <div className="exam-scores-panel-head">
                                    <div><h2 id="assignment-score-list">Kết quả theo học viên</h2>
                                        <span className="exam-scores-muted" role="status">{visible.length} / {total} học viên</span></div>
                                    <div className="exam-scores-list-actions">
                                        <Input aria-label="Tìm học viên theo tên hoặc email" placeholder="Tìm tên hoặc email"
                                            prefix={<SearchOutlined />} value={searchText} allowClear
                                            onChange={event => { setSearchText(event.target.value); setPage(1); }} />
                                        <Button className="exam-scores-analysis-link" icon={<BarChartOutlined />}
                                            aria-label="Đến phần phân tích" onClick={() => {
                                                analysisHeading.current?.scrollIntoView({ block: 'start' });
                                                analysisHeading.current?.focus({ preventScroll: true });
                                            }}><span>Xem phân tích</span></Button>
                                    </div>
                                </div>
                                <div className="exam-scores-filters" role="group" aria-label="Lọc theo trạng thái">
                                    {statusTabs.map(([key, label]) => (
                                        <button type="button" key={key} aria-pressed={filterStatus === key}
                                            onClick={() => { setFilterStatus(key); setPage(1); }}>{label} <span>{counts[key] || 0}</span></button>
                                    ))}
                                    {hiddenInactiveCount > 0 && <Checkbox checked={showInactive}
                                        onChange={event => { setShowInactive(event.target.checked); setPage(1); }}>
                                        Hiện {hiddenInactiveCount} học viên bảo lưu hoặc đã nghỉ
                                    </Checkbox>}
                                </div>
                                {screens.lg ? <Table className="exam-scores-table" size="small" tableLayout="fixed" rowKey="key"
                                    dataSource={visible} columns={columns} scroll={{ x: 1000 }}
                                    pagination={visible.length > PAGE_SIZE ? { pageSize: PAGE_SIZE, showSizeChanger: false, position: ['bottomCenter'] } : false}
                                    locale={{ emptyText: <ContentEmpty compact description="Không có học viên phù hợp" /> }} />
                                : <div className="exam-scores-mobile">
                                    {!visible.length && <ContentEmpty compact description="Không có học viên phù hợp" />}
                                    {[...visible].sort((a,b) => scoreOrder(b,a)).slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(row => (
                                        <article key={row.key}>
                                            <h3><PersonLabel name={row.name} photoURL={row.avatar} /></h3>
                                            <dl className="exam-scores-mobile-details">
                                                {columns.filter(column => column.key !== 'name' && (column.key !== 'comment' || row.comment) &&
                                                    (column.key !== 'grading' || canGrade(row))).map(column => (
                                                    <div key={column.key} data-field={column.key}>
                                                        <dt>{column.title}</dt><dd>{column.render(null, row)}</dd>
                                                    </div>
                                                ))}
                                            </dl>
                                        </article>
                                    ))}
                                    {visible.length > PAGE_SIZE && <Pagination simple current={currentPage} onChange={setPage}
                                        total={visible.length} pageSize={PAGE_SIZE} showSizeChanger={false} />}
                                </div>}
                            </section>
                            <AssignmentScoreAnalysis rows={rows} ranked={ranked} headingRef={analysisHeading} />
                        </div>
                    </Spin>}
            </main>
        </div>
    </FullscreenPanel>;
}
