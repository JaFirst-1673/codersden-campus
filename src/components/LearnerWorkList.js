import { currentAssignment, moduleLabel } from '../utils/classModules';
import { orderTs10Papers } from '../utils/ts10Catalog';
import ContentEmpty from './common/ContentEmpty';
import React, { useState } from 'react';
import { Alert, Button, Input, Pagination, Tag } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
import {
    ClockCircleOutlined, EyeOutlined, FileTextOutlined, SearchOutlined, TrophyOutlined,
} from '../theme/outlinedIcons';
import moment from 'moment';
import { Link } from 'react-router-dom';
import PageState from './common/PageState';
import LearnerStudyTable from './LearnerStudyTable';
import { assignmentDraftKey, readAssignmentDraft } from '../utils/assignmentDraftStorage';
import { workScheduleStatus, assignmentStatus, canDoAssignment, canListLearnerWork, examClosesAt, examOpensAt, examStatus, workTime } from '../utils/learnerWorkStatus';

const scoreFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2, useGrouping: false });
const displayScore = value => value != null && String(value).trim() && Number.isFinite(Number(value))
    ? scoreFormat.format(Number(value)) : null;

const statuses = {
    ready: { label: 'Chưa làm', color: 'blue', group: 'action' },
    inProgress: { label: 'Đang làm', color: 'blue', group: 'action' },
    draft: { label: 'Bản nháp', color: 'gold', group: 'action' },
    returned: { label: 'Cần nộp lại', color: 'orange', group: 'action' },
    returnExpired: { label: 'Hết hạn nộp lại', color: 'red', group: 'closed' },
    overdue: { label: 'Quá hạn', color: 'red', group: 'action' },
    upcoming: { label: 'Chưa mở', color: 'default', group: 'upcoming' },
    unscheduled: { label: 'Chưa đặt giờ', color: 'default', group: 'upcoming' },
    closed: { label: 'Hết giờ vào thi', color: 'default', group: 'closed' },
    pending: { label: 'Chờ duyệt nộp bài', color: 'gold', group: 'done' },
    submitted: { label: 'Đã nộp', color: 'green', group: 'done' },
    awaitingPublication: { label: 'Chờ công bố điểm', color: 'default', group: 'done' },
    graded: { label: 'Đã có điểm', color: 'green', group: 'done' },
    unpublished: { label: 'Chưa công bố điểm', color: 'default', group: 'upcoming' },
};

const textForSearch = value => String(value || '').trim().toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

const assignmentColumns = ['Bài tập', 'Lớp', 'Học phần', 'Hạn nộp', 'Trạng thái', 'Điểm', 'Thao tác'];
const examColumns = ['Bài thi', 'Lớp', 'Học phần', 'Giờ mở', 'Hạn vào thi', 'Thời lượng', 'Trạng thái', 'Điểm', 'Thao tác'];
const formatDate = date => moment(date).format('HH:mm · DD/MM/YYYY');

export function LearnerWorkCard({ studentId, item, type, result, status, parentView, onAction, inTable = false, now = Date.now() }) {
    const isExam = type === 'exam';
    const { label, color } = statuses[status];
    const returned = ['returned', 'returnExpired'].includes(status);
    const date = isExam ? examOpensAt(item) : workTime(returned ? result?.resubmitBy : item.dueDate);
    const closesAt = isExam ? examClosesAt(item) : NaN;
    const score = displayScore(isExam ? result?.score : result?.grade);
    const isReview = status === 'graded' || (status === 'submitted' && !isExam) || (returned && (parentView || status === 'returnExpired'));
    const canWork = !parentView && (isExam ? ['ready', 'inProgress'].includes(status)
        : ['ready', 'draft', 'returned', 'overdue'].includes(status) && canDoAssignment(item, result, now));
    const workLabel = isExam
        ? (status === 'inProgress' ? 'Tiếp tục thi' : 'Vào phòng thi')
        : (returned ? 'Nộp lại' : status === 'draft' ? 'Làm tiếp' : status === 'overdue' ? 'Làm bài muộn' : 'Làm bài');
    const reviewLabel = status === 'graded' ? (isExam ? 'Xem điểm' : 'Xem lại') : 'Xem bài nộp';
    const title = item.title || (isExam ? 'Bài thi' : 'Bài tập');
    const className = item.recipientId ? 'Giao riêng' : item.className;
    const hasScore = status === 'graded' && score != null;
    const statusTags = <>
        <Tag color={color}>{isExam && status === 'ready' ? 'Có thể vào thi' : label}</Tag>
        {!isExam && status === 'draft' && date < now && <Tag color="red">Quá hạn</Tag>}
    </>;
    const closed = !isExam && !parentView && !canWork && (status === 'returnExpired' ||
        (['draft', 'ready', 'overdue'].includes(status) && workScheduleStatus(item, now) === 'closed'));
    const showDraft = closed && (status === 'draft' || (status === 'returnExpired' && result?.lastSavedAt && result?.answers) || (studentId &&
        readAssignmentDraft(assignmentDraftKey(item.key, studentId, result?.attempt))));
    const actions = <>
        {showDraft && <Button onClick={() => onAction('draft', item)}>Xem bản nháp</Button>}
        {canWork && <Button type="primary" icon={<ArrowRightOutlined />} onClick={() => onAction(isExam ? 'exam' : 'submit', item)}>{workLabel}</Button>}
        {isReview && <Button icon={<EyeOutlined />} onClick={() => onAction(isExam ? 'viewExam' : 'view', item, result)}>{reviewLabel}</Button>}
    </>;
    const icon = <span className="learner-work-icon" aria-hidden="true">{isExam ? <TrophyOutlined /> : <FileTextOutlined />}</span>;

    if (inTable) return (
        <tr data-status={status}>
            <th scope="row"><span className="learner-study-title">{icon}<span>{title}</span></span></th>
            <td className="learner-study-class">{className || '—'}</td>
            <td className="learner-study-number">{item.hocPhan || '—'}</td>
            <td className="learner-study-date">
                {Number.isFinite(date) ? formatDate(date) : 'Chưa đặt'}
                {returned && <small>Nộp lại</small>}
            </td>
            {isExam && <>
                <td className="learner-study-date">{Number.isFinite(closesAt) ? formatDate(closesAt) : '—'}</td>
                <td className="learner-study-number">{item.durationMinutes > 0 ? `${item.durationMinutes} phút` : '—'}</td>
            </>}
            <td><div className="learner-study-status">{statusTags}</div></td>
            <td className="learner-study-score">{hasScore ? <strong>{score}</strong> : '—'}</td>
            <td>{canWork || isReview ? actions : '—'}</td>
        </tr>
    );

    return (
        <article className="learner-work-card" data-status={status}>
            {icon}
            <div className="learner-work-info">
                <h3>{title}</h3>
                <div className="learner-work-meta">
                    {className && <span>{className}</span>}
                    {item.hocPhan && <span>Học phần {item.hocPhan}</span>}
                    <span><ClockCircleOutlined aria-hidden="true" /> {isExam ? 'Giờ mở' : returned ? 'Hạn nộp lại' : 'Hạn nộp'} {Number.isFinite(date) ? formatDate(date) : 'chưa đặt'}</span>
                    {Number.isFinite(closesAt) && <span>Hạn vào thi {formatDate(closesAt)}</span>}
                    {isExam && item.durationMinutes > 0 && <span>{item.durationMinutes} phút</span>}
                </div>
            </div>
            <div className="learner-work-status">
                {statusTags}
                {hasScore && <strong>{score} điểm</strong>}
            </div>
            {(canWork || isReview) && <div className="learner-work-action">{actions}</div>}
        </article>
    );
}

const PAGE_SIZE = 8;

export default function LearnerWorkList({ studentId, type, items, results, loading, error, parentView, modules, focusId, onAction, now = Date.now() }) {
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState('all');
    const [page, setPage] = useState(1);
    const [scope, setScope] = useState('current');
    const isExam = type === 'exam';
    const name = isExam ? 'bài thi' : 'bài tập';
    if (loading) return <PageState title={`Đang tải ${name}`} busy />;
    if (error) return <Alert showIcon type="error" message={`Chưa tải được ${name}`} description="Tải lại trang để thử lại." />;

    const query = textForSearch(search);
    const currentModule = modules?.size ? moduleLabel(modules) : null;
    const showsCurrent = scope === 'current' && currentModule != null;
    const moduleNumbers = [...new Set(items.filter(item => canListLearnerWork(item, results.get(item.key), now, isExam))
        .map(item => Number(item.hocPhan)).filter(value => Number.isInteger(value) && value > 0))].sort((a, b) => a - b);
    const selectedModule = scope !== 'all' && !showsCurrent ? scope === 'current' ? null : scope : null;
    const rows = items
        .filter(item => canListLearnerWork(item, results.get(item.key), now, isExam))
        .filter(item => {
            if (focusId) return item.key === focusId;
            if (selectedModule) return Number(item.hocPhan) === Number(selectedModule);
            return !showsCurrent || currentAssignment(item, results.get(item.key), modules, now);
        })
        .map(item => {
            const result = results.get(item.key);
            const status = isExam ? examStatus(item, result, parentView, now) : assignmentStatus(item, result, now);
            return { item, result, status };
        });
    const filtered = orderTs10Papers(rows.filter(({ item, status }) =>
        (focusId || filter === 'all' || statuses[status].group === filter)
        && (focusId || !query || textForSearch(`${item.title || ''} ${item.className || ''}`).includes(query))),
    ({ item }) => item.title);
    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const options = [{ value: 'all', label: 'Mọi trạng thái' }];
    if (!isExam || !parentView) options.push({ value: 'action', label: isExam ? 'Có thể làm' : 'Chưa hoàn thành' });
    if (isExam) options.push({ value: 'upcoming', label: parentView ? 'Chưa công bố điểm' : 'Chưa mở' },
        { value: 'closed', label: 'Hết giờ vào thi' });
    options.push({ value: 'done', label: 'Đã nộp hoặc có điểm' });

    const selectFilter = value => { setFilter(value); setPage(1); };
    if (!isExam) options.push({ value: 'closed', label: 'Hết hạn nộp lại' });
    const quickFilters = options.filter(option => option.value !== 'closed');

    return (
        <section className="learner-work-list learner-study-panel" aria-labelledby="learner-work-heading">
            <header className="learner-study-panel-header"><h2 id="learner-work-heading">Danh sách {name}</h2></header>
            {!focusId && <div className="learner-study-facets" role="group" aria-label={`Lọc nhanh ${name}`}>
                {quickFilters.map(({ value, label }) => <button type="button" key={value} aria-pressed={filter === value}
                    onClick={() => selectFilter(value)} className="learner-study-facet">
                    {value === 'all' ? 'Tất cả' : label}
                    <span>{value === 'all' ? rows.length : rows.filter(({ status }) => statuses[status].group === value).length}</span>
                </button>)}
            </div>}
            {focusId ? <p className="learner-work-count"><Link to={isExam ? '/exams' : '/assignments'}>Xem tất cả {name}</Link></p> : <div className="learner-work-filters">
                <Input value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}
                    allowClear prefix={<SearchOutlined />} aria-label={`Tìm ${name}`} placeholder={`Tìm ${name}`} />
                {(currentModule != null || moduleNumbers.length > 0) && <select
                    value={scope === 'current' && currentModule == null ? 'all' : scope} aria-label="Học phần"
                    onChange={event => { setScope(event.target.value); setPage(1); }}>
                    {currentModule != null && <option value="current">Học phần hiện tại ({currentModule}) và bài cần làm tiếp</option>}
                    <option value="all">Tất cả học phần</option>
                    {moduleNumbers.map(value => <option key={value} value={value}>Học phần {value}</option>)}
                </select>}
                <select value={filter} aria-label="Trạng thái" onChange={event => selectFilter(event.target.value)}>
                    {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
            </div>}
            <p className="learner-work-count" role="status">{filtered.length} / {rows.length} {name}</p>
            {filtered.length ? (
                <LearnerStudyTable labelledBy="learner-work-heading" columns={isExam ? examColumns : assignmentColumns}>
                    {filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(row =>
                        <LearnerWorkCard studentId={studentId} key={row.item.key} {...row} inTable type={type} parentView={parentView} onAction={onAction} now={now} />)}
                </LearnerStudyTable>
            ) : <ContentEmpty compact
                description={focusId && !rows.length ? `Không tìm thấy ${name} này` : !items.length ? `Chưa có ${name}` : `Không tìm thấy ${name} phù hợp`}>
                {!focusId && (search || filter !== 'all' || scope !== 'all') && !!items.length &&
                    <Button onClick={() => { setSearch(''); setScope('all'); selectFilter('all'); }}>Xóa bộ lọc</Button>}
            </ContentEmpty>}
            {pageCount > 1 && <Pagination current={currentPage} total={filtered.length} pageSize={PAGE_SIZE}
                showSizeChanger={false} onChange={setPage} className="learner-work-pagination" />}
        </section>
    );
}
