import { lazyWithRetry as lazy } from '../utils/loadChunk';
import useLearnerReports from '../hooks/useLearnerReports';
import React, { Suspense, useCallback, useState } from 'react';
import { Alert, Button, Spin, Tag } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
import { FileTextOutlined } from '../theme/outlinedIcons';
import { useSearchParams } from 'react-router-dom';
import moment from 'moment';
import ClassClosureNotice from '../components/ClassClosureNotice';
import LearnerStudyTable from '../components/LearnerStudyTable';
import ContentEmpty from '../components/common/ContentEmpty';
import PageState from '../components/common/PageState';
import { useLearnerIdentity, useLearnerLessons } from '../hooks/useLearnerStudy';
import { workTime } from '../utils/learnerWorkStatus';
import '../styles/learnerStudy.css';

const EvaluationReportModal = lazy(() => import('../components/EvaluationReportModal'));

const reportColumns = ['Học phần', 'Lớp', 'Ngày', 'Trạng thái', 'Thao tác'];

export default function StudentReportsPage() {
    const identity = useLearnerIdentity();
    const { studentId, parentView, allClasses, allUsers } = identity;
    const { items, loading, error } = useLearnerLessons(identity);
    const { reports, signedReports, signatureError } = useLearnerReports(studentId, items);
    const [params, setParams] = useSearchParams();
    const [moduleFilter, setModule] = useState('all');
    const [statusFilter, setStatus] = useState('all');
    const viewReport = useCallback(id => {
        setParams(current => {
            const next = new URLSearchParams(current);
            if (id) next.set('reportLessonId', id); else next.delete('reportLessonId');
            return next;
        });
    }, [setParams]);
    const closeReport = useCallback(() => viewReport(null), [viewReport]);
    const modules = [...new Set(reports.map(({ lesson }) => String(lesson.hocPhan || '')).filter(Boolean))].sort((a, b) => a - b);
    const byModule = reports.filter(({ lesson }) => moduleFilter === 'all' || String(lesson.hocPhan) === moduleFilter);
    const statuses = [
        { value: 'all', label: 'Tất cả báo cáo', count: byModule.length },
        { value: 'published', label: 'Đã công bố', count: byModule.filter(row => row.published).length },
        ...(signedReports ? [
            { value: 'unsigned', label: parentView ? 'Chờ học sinh xác nhận' : 'Cần xác nhận',
                count: byModule.filter(row => row.published && !row.signed).length },
            { value: 'signed', label: 'Đã xác nhận', count: byModule.filter(row => row.signed).length },
        ] : []),
    ];
    const shown = byModule.filter(row => {
        if (statusFilter === 'published') return row.published;
        if (!signedReports) return true;
        if (statusFilter === 'signed') return row.signed;
        if (statusFilter === 'unsigned') return row.published && !row.signed;
        return true;
    });
    const selected = reports.find(({ lesson, published }) => published && lesson.key === params.get('reportLessonId'))?.lesson;

    if (loading) return <PageState title="Đang tải báo cáo học phần" busy />;
    if (error) return <Alert type="error" showIcon message="Chưa tải được báo cáo học phần" />;
    if (!studentId) return <Alert type="info" showIcon message="Chưa có thông tin học sinh được liên kết." />;
    return <div className="learner-study learner-study--reports">
        <ClassClosureNotice classes={allClasses} studentId={studentId} />
        {params.has('reportLessonId') && !selected && <Alert type="warning" showIcon
            message="Không thể mở báo cáo từ liên kết này."
            description="Báo cáo có thể chưa được công bố hoặc không còn khả dụng. Bạn có thể chọn báo cáo khác bên dưới."
            action={<button type="button" onClick={closeReport}>Về danh sách</button>} />}
        {signatureError && <Alert type="warning" showIcon message="Chưa tải được trạng thái xác nhận. Bạn vẫn có thể mở báo cáo." />}
        <section className="learner-study-panel" aria-labelledby="learner-report-heading">
            <header className="learner-study-panel-header"><h2 id="learner-report-heading">Báo cáo học phần</h2></header>
            <div className="learner-study-facets" role="group" aria-label="Lọc nhanh báo cáo">
                {statuses.map(({ value, label, count }) => <button key={value} type="button"
                    className="learner-study-facet" aria-pressed={statusFilter === value} onClick={() => setStatus(value)}>
                    {label}<span>{count}</span>
                </button>)}
            </div>
            {modules.length > 0 && <div className="learner-work-filters">
                <select aria-label="Học phần" value={moduleFilter} onChange={event => setModule(event.target.value)}>
                    <option value="all">Tất cả học phần</option>
                    {modules.map(module => <option key={module} value={module}>Học phần {module}</option>)}
                </select>
            </div>}
            <p className="learner-work-count" role="status">{shown.length} / {byModule.length} báo cáo</p>
            {shown.length ? <LearnerStudyTable labelledBy="learner-report-heading" columns={reportColumns}>
                {shown.map(({ lesson, published, signed, automatic, pending }) => {
                    const date = moment(typeof lesson.date === 'string' ? lesson.date : workTime(lesson.date));
                    return <tr key={lesson.key}>
                        <th scope="row">
                            <span className="learner-study-title">
                                <span className="learner-work-icon" aria-hidden="true"><FileTextOutlined /></span>
                                <span>Học phần {lesson.hocPhan || '—'}</span>
                            </span>
                        </th>
                        <td className="learner-study-class">{lesson.className || lesson.subjectName || '—'}</td>
                        <td className="learner-study-date">{date.isValid() ? date.format('DD/MM/YYYY') : '—'}</td>
                        <td><Tag color={signed ? 'green' : published ? signedReports ? 'gold' : 'blue' : 'default'}>
                            {automatic ? 'Tự xác nhận' : signed ? 'Đã xác nhận' : published ? signedReports ? 'Chờ xác nhận' : 'Đã công bố' : 'Chưa công bố'}
                        </Tag></td>
                        <td>{published
                            ? <Button icon={<ArrowRightOutlined aria-hidden="true" />} onClick={() => viewReport(lesson.key)}>{pending && !parentView ? 'Đọc và xác nhận' : 'Xem báo cáo'}</Button>
                            : '—'}</td>
                    </tr>;
                })}
            </LearnerStudyTable>
                : <ContentEmpty compact description={reports.length ? 'Không có báo cáo phù hợp' : 'Chưa có báo cáo học phần'} />}
        </section>
        <Suspense fallback={<Spin />}>
            {selected && <EvaluationReportModal key={selected.key} open onCancel={closeReport} lessonId={selected.key}
                studentId={studentId} userRole={parentView ? 'parent' : 'student'} allUsers={allUsers} />}
        </Suspense>
    </div>;
}
