import React, { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { Alert, App, Button, Card, Empty, Form, Grid, Input, List, Modal, Radio, Select, Space, Spin, Table, Tag, Typography } from 'antd';
import { ArrowLeftOutlined, CopyOutlined, ReloadOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import ClassProfile from '../components/ClassProfile';
import ReportRoster from '../components/common/ReportRoster';
import ReportStudentRow from '../components/ReportStudentRow';
import { DirectoryCard, DirectoryIdentity, DirectoryResults, DirectorySurface, directoryColumns } from '../components/common/DirectorySurface';
import { coordinatorItems, coordinatorView } from '../layouts/coordinatorNavigation';
import { ATTENDANCE_LABELS } from '../utils/attendanceImport';
import AssistantExamRoom from '../components/AssistantExamRoom';
import { FollowUpList, ParentDraftList, SupportTickets } from '../components/FollowUpWorkflows';
import { ROLE_LABELS, hasRole } from '../utils/roles';
import { CASE_CONFIGS, STATUS } from '../config/caseConfig';
import { useAuth } from '../context/UserContext';
import { coordinatorWorkspace } from '../services/firebase/coordinatorWorkspace';
import { isCoordinatorOnly } from '../utils/roles';
import '../styles/coordinatorWorkspace.css';
import AttendanceHeader from '../components/common/AttendanceHeader';
import CaseJournalEntry from '../components/common/CaseJournalEntry';
import CaseToolbar from '../components/common/CaseToolbar';
import { SafetyCertificateOutlined } from '../theme/outlinedIcons';
import { CaseColumns, CaseField, CaseStatusBadge, CaseWorkspace, RequestWorkspace } from '../components/common/CaseWorkspace';
import { CertificateRequestDetail } from '../components/Certificate/CertificateRequestDetail';
import { GradebookTableSurface, ScorePill } from '../components/common/GradebookPresentation';
import { PersonLabel } from '../components/common/PersonAvatar';
import GradebookFilters from '../components/common/GradebookFilters';

const { Paragraph, Text } = Typography;
const dateTime = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });
const formatDate = value => value ? dateTime.format(value) : '—';
const lessonDate = value => value ? value.split('-').reverse().join('/') : '—';
const options = (rows, label = 'name') => rows?.map(row => ({ value: row.id, label: row[label] || row.id })) || [];
const errorText = error => error?.message || 'Chưa thể tải dữ liệu. Vui lòng thử lại.';
const statusLabels = { missing: 'Chưa nộp', draft: 'Bản nháp', submitted: 'Đã nộp', completed: 'Đã nộp', graded: 'Đã chấm',
    returned: 'Đã trả bài', in_progress: 'Đang làm', preflight: 'Đang chuẩn bị', pending: 'Đang chờ', working: 'Đang hỗ trợ',
    resolved: 'Đã xử lý', approved: 'Đã duyệt', rejected: 'Từ chối', active: 'Có hiệu lực', revoked: 'Đã thu hồi',
    did_not_attend: 'Vắng thi', excused: 'Có phép' };
const eventTypes = { TAB: 'Chuyển thẻ', CAM: 'Camera', CAMERA: 'Camera', MANUAL: 'Ghi nhận thủ công' };
const eventReasons = { tab_hidden: 'Ẩn thẻ', focus_lost: 'Rời cửa sổ thi', fullscreen_exit: 'Thoát toàn màn hình',
    camera_stopped: 'Camera dừng', screen_stopped: 'Dừng chia sẻ màn hình', advanced_connection: 'Gián đoạn kết nối',
    advanced_tabs: 'Chuyển thẻ nhiều lần', advanced_static: 'Tín hiệu hình ảnh ngừng thay đổi' };
const statusTones = { graded: 'success', approved: 'success', active: 'success', resolved: 'success',
    in_progress: 'active', working: 'active', submitted: 'active', completed: 'active', pending: 'waiting',
    preflight: 'waiting', rejected: 'danger', revoked: 'danger', did_not_attend: 'danger' };
const statusTag = status => <Tag className="cd-assistant-status" data-tone={statusTones[status] || 'neutral'}>
    {statusLabels[status] || status || '—'}
</Tag>;
const certType = row => row.type === 'course' ? 'Hoàn thành khóa học' : row.module ? `PCAP · Học phần ${row.module}` : 'PCAP';
const NO_PHOTOS = {};
const learnerColumn = (photos, identify = row => row.id) => ({
    title: 'Học viên', dataIndex: 'name',
    render: (name, row) => <DirectoryIdentity name={name} photoURL={photos[identify(row)]} />,
});
const modulesIn = rows => [...new Set(rows?.map(row => row.module).filter(Boolean))].sort((a, b) => a - b);

function ModuleFilter({ value, modules, onChange, allowAll = true }) {
    const values = [...new Set([...(modules || []), ...(value ? [Number(value)] : [])])].filter(Boolean).sort((a, b) => a - b);
    return <Filter label="Học phần"><Select aria-label="Học phần"
        placeholder="Chọn học phần" value={value || (allowAll ? 'all' : undefined)} onChange={next => onChange(next === 'all' ? null : next)}
        options={[...(allowAll ? [{ value: 'all', label: 'Tất cả học phần' }] : []), ...values.map(module => ({
            value: String(module), label: `Học phần ${module}`,
        }))]} /></Filter>;
}

function useWorkspaceData(action, fields = {}, { enabled = true, poll = 20000, scope = '' } = {}) {
    const key = JSON.stringify(fields);
    const [version, setVersion] = useState(0);
    const [state, setState] = useState(null);
    const identity = `${action}|${scope}|${key}`;
    useEffect(() => {
        if (!enabled) return undefined;
        let disposed = false;
        let timer;
        let fetching = false;
        async function load() {
            if (fetching) return;
            if (document.visibilityState === 'hidden') {
                if (poll) timer = setTimeout(load, poll);
                return;
            }
            fetching = true;
            try {
                const data = await coordinatorWorkspace(action, JSON.parse(key));
                if (!disposed) {
                    setState({ identity, data });
                }
            } catch (error) {
                if (!disposed) setState({ identity, error });
            } finally {
                fetching = false;
                if (!disposed && poll) timer = setTimeout(load, poll);
            }
        }
        function onFocus() { clearTimeout(timer); load(); }
        load();
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onFocus);
        return () => { disposed = true; clearTimeout(timer); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); };
    }, [action, enabled, identity, key, poll, version]);
    const current = enabled && state?.identity === identity ? state : null;
    return { data: current?.data, error: current?.error, loading: enabled && !current,
        reload: () => setVersion(previous => previous + 1) };
}

function Filter({ label, children }) {
    const id = React.useId();
    return <div><label htmlFor={id}>{label}</label>{React.cloneElement(children, { id })}</div>;
}

function DataTable({ resource, columns, empty, className, dataSource, pagination, rowKey = 'id', ...props }) {
    const { userData } = useAuth();
    const { md } = Grid.useBreakpoint();
    const rows = dataSource || resource.data?.rows || [];
    const paging = pagination || { pageSize: 12, hideOnSinglePage: true };
    const emptyText = <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={empty} />;
    if (resource.error) return <Alert showIcon type="error" message={errorText(resource.error)}
        action={<Button size="small" onClick={resource.reload}>Thử lại</Button>} />;
    if (isCoordinatorOnly(userData?.firestore) && !md) return <List className="accounts-mobile-list cd-assistant-records"
        rowKey={rowKey} loading={resource.loading} dataSource={rows} locale={{ emptyText }}
        pagination={rows.length > (paging.pageSize || 12) ? { ...paging, align: 'center', size: 'small' } : false} renderItem={(row, index) => {
            const entries = columns.map(column => {
                const value = row[column.dataIndex];
                return [column.title, column.render ? column.render(value, row, index) : value];
            });
            const [title, head] = entries.shift();
            const actions = entries.find(([label]) => label === 'Thao tác')?.[1];
            const fields = entries.filter(([label, value]) => label !== 'Thao tác' && value !== null && value !== undefined && value !== '');
            return <List.Item><article className="accounts-mobile-card">
                <div className="cd-assistant-record-title">{head ?? title}</div>
                {!!fields.length && <dl className="cd-assistant-record-fields">{fields.map(([label, value]) => (
                    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                ))}</dl>}
                {props.expandable?.rowExpandable(row) && <details className="cd-assistant-record-replies">
                    <summary>Xem phản hồi</summary>{props.expandable.expandedRowRender(row)}
                </details>}
                {actions && <div className="cd-assistant-record-actions">{actions}</div>}
            </article></List.Item>;
        }} />;
    return <Table className={className || "accounts-table"} rowKey={rowKey} size="middle" loading={resource.loading} columns={columns}
        dataSource={rows} scroll={{ x: 'max-content' }} locale={{ emptyText }}
        pagination={paging} {...props} />;
}

function Results({ classId, params, update, classFilter, photos }) {
    const kind = params.get('kind') === 'exam' ? 'exam' : 'assignment';
    const workId = params.get('work') || undefined;
    const module = params.get('module');
    const result = useWorkspaceData('results', { classId, kind, workId, module });
    const maxScore = result.data?.works?.find(row => row.id === result.data.selected)?.maxScore ?? 10;
    return <div className="gb-root lg-bg-aurora">
        <GradebookFilters>
            {classFilter}
            <Filter label="Loại kết quả"><Select value={kind} onChange={value => update({ kind: value, work: null, module: null })}
                options={[{ value: 'assignment', label: 'Bài tập' }, { value: 'exam', label: 'Bài thi' }]} /></Filter>
            <ModuleFilter value={module} modules={result.data?.modules} onChange={value => update({ module: value, work: null })} />
            <Filter label={kind === 'exam' ? 'Bài thi' : 'Bài tập'}><Select placeholder="Chọn bài"
                value={result.data?.selected || undefined} showSearch optionFilterProp="label"
                options={options(result.data?.works, 'title')} onChange={value => update({ work: value })} /></Filter>
            {workId && result.error && <Button onClick={() => update({ work: null })}>Chọn lại bài</Button>}
        </GradebookFilters>
        <GradebookTableSurface title="Bảng điểm học viên">
        <DataTable resource={result} className="gb-table gb-scroll" size="large" empty="Lớp chưa có kết quả cho mục này" scroll={{ x: 800 }} pagination={{ pageSize: 15, position: ['bottomCenter'], showSizeChanger: false,
            showTotal: count => <Text type="secondary">Tổng {count} học viên</Text> }} columns={[
            learnerColumn(photos), { title: 'Mã học viên', dataIndex: 'code', render: value => value || '—' },
            { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
            { title: 'Điểm', dataIndex: 'score', render: value => <ScorePill score={value} total={maxScore} /> },
            { title: 'Thời điểm nộp', dataIndex: 'submittedAt', render: formatDate },
        ]} />
        </GradebookTableSurface>
    </div>;
}

function Reports({ classId, params, update, classFilter, photos }) {
    const reportId = params.get('report') || undefined;
    const module = params.get('module');
    const result = useWorkspaceData('reports', { classId, reportId, module });
    const studentId = params.get('student');
    const selected = result.data?.rows.find(row => row.id === studentId);
    if (selected) return <div className="report-page report-container report-dashboard">
        <header className="report-personal-heading">
            <Button icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={() => update({ student: null })}>Về danh sách</Button>
            <div className="report-heading"><h2><PersonLabel name={selected.name} photoURL={photos[selected.id]} size={44} /></h2></div>
            <Tag color={selected.published ? 'success' : undefined}>{selected.published ? 'Đã công bố' : 'Bản nháp'}</Tag>
        </header>
        {[
            ['Kiến thức đã học', selected.learned], ['Kiến thức sắp học', selected.upcoming], ['Nhận xét', selected.review],
        ].map(([title, content]) => <section className="report-surface" key={title}>
            <div className="report-section-heading"><h2>{title}</h2></div>
            <div className="report-editor-body cd-preserve-lines">{content || '—'}</div>
        </section>)}
    </div>;
    return <div className="report-page report-container report-dashboard"><ReportRoster title="Danh sách báo cáo" filters={<>
        {classFilter}
        <ModuleFilter value={module} modules={result.data?.modules} onChange={value => update({ module: value, report: null, student: null })} />
        <Filter label="Báo cáo học phần"><Select placeholder="Chọn học phần"
            value={result.data?.selected || undefined} onChange={value => update({ report: value, student: null })}
            options={result.data?.options.map(row => ({ value: row.id,
                label: [row.module && `Học phần ${row.module}`,
                    row.date && formatDate(row.date)].filter(Boolean).join(' · ') || 'Báo cáo học phần' })) || []} /></Filter>
    </>} actions={reportId && result.error && <Button onClick={() => update({ report: null, student: null })}>Chọn lại buổi</Button>}>
        {result.error ? <Alert showIcon type="error" message={errorText(result.error)}
            action={<Button size="small" onClick={result.reload}>Thử lại</Button>} />
            : <>
                {result.loading ? <div className="report-loading" role="status"><Spin /> Đang tải báo cáo…</div>
                    : result.data?.rows.length ? <ul className="report-rows">{result.data.rows.map(row => (
                        <ReportStudentRow key={row.id} name={row.name} photo={photos[row.id]} status={row.published ? 'published' : 'draft'}>
                            <Button onClick={() => update({ student: row.id })}>Xem báo cáo</Button>
                        </ReportStudentRow>
                    ))}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Lớp chưa có báo cáo học phần" />}
            </>}
    </ReportRoster></div>;
}

function CaseDetail({ classId, caseId, close, onUpdated, photos }) {
    const { message } = App.useApp();
    const [form] = Form.useForm();
    const [saving, setSaving] = useState(false);
    const record = useWorkspaceData('cases', { classId, caseId });
    const row = record.data?.selected;
    async function save(fields) {
        setSaving(true);
        try {
            await coordinatorWorkspace('caseUpdate', { classId, caseId, ...fields });
            form.resetFields();
            message.success('Đã cập nhật hồ sơ hỗ trợ');
            record.reload();
            onUpdated();
        } catch (error) { message.error(errorText(error)); }
        finally { setSaving(false); }
    }
    const config = CASE_CONFIGS[row?.type] || CASE_CONFIGS.other;
    return <CaseWorkspace toolbar={<CaseToolbar config={row && config} code={row?.code} onBack={close}>
        {row && <CaseStatusBadge status={row.status} />}
    </CaseToolbar>}>
        {record.loading && <Card loading />}
        {record.error && <Alert showIcon type="error" message={errorText(record.error)} />}
        {row && <CaseColumns count={row.logs.length}
            information={<dl className="cd-case-fields">
                <CaseField label="Học viên"><PersonLabel name={row.name || '—'} photoURL={photos[row.studentId]} /></CaseField>
                {row.details.filter(field => field.key !== 'classId').map(field => <CaseField key={field.key}
                    label={config.fields.find(item => item.name === field.key)?.label || field.key}>
                    <span className="cd-preserve-lines">{field.value}</span>
                </CaseField>)}
            </dl>}
            journal={row.logs.length ? row.logs.map((log, index) => <CaseJournalEntry key={log.id || index} plain
                log={{ note: log.note, createdAt: log.date, createdBy: log.author || 'Hệ thống' }} />)
                : <Paragraph type="secondary">Chưa có nhật ký.</Paragraph>}
            composer={<Form form={form} layout="vertical" onFinish={save} disabled={saving}>
                <Form.Item name="status" label="Cập nhật trạng thái">
                    <Select allowClear placeholder="Chọn trạng thái" options={Object.entries(STATUS)
                        .map(([value, item]) => ({ value, label: item.label }))} />
                </Form.Item>
                <Form.Item name="note" label="Thêm phản hồi">
                    <Input.TextArea maxLength={2000} autoSize={{ minRows: 2, maxRows: 4 }} />
                </Form.Item>
                <Button type="primary" htmlType="submit" loading={saving}>Lưu cập nhật</Button>
            </Form>} />}
    </CaseWorkspace>;
}

function Cases({ classId, params, update, classFilter, photos }) {
    const result = useWorkspaceData('cases', { classId });
    const caseId = params.get('case');
    if (caseId) return <CaseDetail key={caseId} classId={classId} caseId={caseId} photos={photos} close={() => update({ case: null })} onUpdated={result.reload} />;
    return <DirectorySurface title="Danh sách hồ sơ hỗ trợ" filters={classFilter} filterLabel="Bộ lọc hồ sơ">
        <DataTable resource={result} empty="Bạn chưa được giao hồ sơ hỗ trợ nào trong lớp này" columns={[
            { title: 'Mã hồ sơ', dataIndex: 'code' },
            learnerColumn(photos, row => row.studentId),
            { title: 'Loại hồ sơ', dataIndex: 'type', render: type => CASE_CONFIGS[type]?.label || 'Hỗ trợ khác' },
            { title: 'Trạng thái', dataIndex: 'status', render: status => <CaseStatusBadge status={status} /> },
            { title: 'Cập nhật', dataIndex: 'updatedAt', render: formatDate },
            { title: 'Thao tác', render: (_, row) => <Button onClick={() => update({ case: row.id, class: classId }, { replace: false })}>Mở hồ sơ</Button> },
        ]} />
    </DirectorySurface>;
}

function CertificateForm({ classId, students, close, onSent }) {
    const { message } = App.useApp();
    const [form] = Form.useForm();
    const [busy, setBusy] = useState(false);
    const type = Form.useWatch('type', form);
    async function submit(fields) {
        setBusy(true);
        try {
            await coordinatorWorkspace('certificateRequest', { classId, ...fields });
            message.success('Đã gửi yêu cầu cấp chứng chỉ');
            onSent();
            close();
        } catch (error) { message.error(errorText(error)); }
        finally { setBusy(false); }
    }
    return <RequestWorkspace title="Yêu cầu cấp chứng chỉ" icon={SafetyCertificateOutlined} onBack={close} information={
        <Form form={form} layout="vertical" onFinish={submit} disabled={busy} initialValues={{ type: 'course' }}>
            <Form.Item name="studentId" label="Học viên" rules={[{ required: true, message: 'Chọn học viên.' }]}>
                <Select showSearch optionFilterProp="label" options={options(students)} />
            </Form.Item>
            <Form.Item name="type" label="Loại chứng chỉ">
                <Select options={[{ value: 'course', label: 'Hoàn thành khóa học' }, { value: 'pcap_module', label: 'PCAP theo học phần' }]} />
            </Form.Item>
            {type === 'pcap_module' && <Form.Item name="moduleNumber" label="Học phần" preserve={false} rules={[{ required: true, message: 'Chọn học phần.' }]}>
                <Select options={[1, 2, 3, 4, 5].map(value => ({ value, label: `Học phần ${value}` }))} />
            </Form.Item>}
            <Form.Item name="note" label="Ghi chú cho Admin"><Input.TextArea maxLength={2000} rows={3} /></Form.Item>
            <Button htmlType="submit" type="primary" loading={busy}>Gửi Admin duyệt</Button>
        </Form>
    } />;
}

function Certificates({ classId, classFilter, params, update, photos }) {
    const requestId = params.get('certificateRequest');
    const close = () => update({ certificateRequest: null });
    const search = params.get('q') || '';
    const result = useWorkspaceData('certificates', { classId });
    const allCertificates = result.data?.certificates || [];
    const type = params.get('certType') || 'all';
    const status = params.get('certStatus') || 'all';
    const certificates = allCertificates.filter(row =>
        (type === 'all' || row.type === type) && (status === 'all' || row.status === status) &&
        [row.name, row.code, row.course].some(value => (value || '').toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))));
    if (requestId === 'new') return <CertificateForm classId={classId} students={result.data?.students || []}
        close={close} onSent={result.reload} />;
    if (requestId) {
        const row = result.data?.requests.find(item => item.id === requestId);
        return row ? <CertificateRequestDetail row={row} photoURL={photos[row.studentId]} close={close} />
            : <RequestWorkspace title="Yêu cầu cấp chứng chỉ" icon={SafetyCertificateOutlined} onBack={close}
                information={result.loading ? <Spin /> : <Alert showIcon type={result.error ? 'error' : 'info'}
                    message={result.error?.message || 'Không tìm thấy yêu cầu trong lớp này.'} />} />;
    }
    return <div className="cd-coordinator">
        <DirectorySurface title="Danh sách chứng chỉ"
            summary={result.loading ? undefined : `${allCertificates.length} chứng chỉ · ${result.data?.requests.filter(row => row.status === 'pending').length || 0} yêu cầu chờ duyệt`}
            actions={<>
                <Button type="primary" icon={<PlusOutlined />} disabled={!result.data?.students.length}
                    onClick={() => update({ certificateRequest: 'new', class: classId }, { replace: false })}>Yêu cầu cấp chứng chỉ</Button>
                <Button icon={<ReloadOutlined />} onClick={result.reload} loading={result.loading}>Làm mới</Button>
            </>} filterLabel="Bộ lọc chứng chỉ" filters={<>
                <label className="accounts-search">Tra cứu chứng chỉ
                    <Input aria-label="Tra cứu chứng chỉ" placeholder="Tìm theo tên, mã, khóa học…" prefix={<SearchOutlined aria-hidden="true" />}
                        value={search} onChange={event => update({ q: event.target.value || null })} allowClear />
                </label>
                {classFilter}
                <Filter label="Loại chứng chỉ"><Select value={type}
                    onChange={value => update({ certType: value === 'all' ? null : value })}
                    options={[{ value: 'all', label: 'Tất cả loại' }, { value: 'course', label: 'Học phần' }, { value: 'pcap_module', label: 'PCAP Module' }]} /></Filter>
                <Filter label="Trạng thái"><Select value={status}
                    onChange={value => update({ certStatus: value === 'all' ? null : value })}
                    options={[{ value: 'all', label: 'Tất cả trạng thái' }, { value: 'active', label: 'Hoạt động' }, { value: 'revoked', label: 'Đã thu hồi' }]} /></Filter>
            </>}>
        <DataTable resource={result} dataSource={certificates} empty={allCertificates.length ? "Không có chứng chỉ khớp bộ lọc" : "Lớp này chưa có chứng chỉ"} columns={[
            learnerColumn(photos, row => row.studentId), { title: 'Mã chứng chỉ', dataIndex: 'code' },
            { title: 'Khóa học / Học phần', dataIndex: 'course' },
            { title: 'Trạng thái', dataIndex: 'status', render: statusTag }, { title: 'Ngày cấp', dataIndex: 'issuedAt', render: formatDate },
        ]} />
        </DirectorySurface>
        {!result.error && <DirectorySurface title="Yêu cầu đã gửi">
            {result.loading || result.data?.requests.length ? <DataTable resource={result} dataSource={result.data?.requests || []} empty="Bạn chưa gửi yêu cầu nào cho lớp này" columns={[
                learnerColumn(photos, row => row.studentId), { title: 'Loại chứng chỉ', render: (_, row) => certType(row) },
                { title: 'Trạng thái', dataIndex: 'status', render: statusTag }, { title: 'Ngày gửi', dataIndex: 'date', render: formatDate },
                { title: 'Kết quả', render: (_, row) => row.decision || row.certCode || '—' },
                { title: 'Thao tác', render: (_, row) => <Button onClick={() => update({ certificateRequest: row.id, class: classId }, { replace: false })}>Xem yêu cầu</Button> },
            ]} /> : <p className="cd-assistant-empty-summary">Bạn chưa gửi yêu cầu nào cho lớp này.</p>}
        </DirectorySurface>}
    </div>;
}

function Monitor({ classId, params, update, classFilter, photos }) {
    const { message } = App.useApp();
    const [notice, setNotice] = useState(null);
    const [busy, setBusy] = useState(false);
    const [initialStudent, setInitialStudent] = useState(null);
    const list = useWorkspaceData('monitorList', { classId });
    const module = params.get('module');
    const exams = list.data?.rows?.filter(row => !module || String(row.module) === module) || [];
    const examId = exams.find(row => row.id === params.get('exam'))?.id || exams[0]?.id;
    const monitor = useWorkspaceData('monitor', { classId, examId }, { enabled: Boolean(examId), poll: 10000 });
    const recipient = notice && notice.examId === examId && notice.classId === classId && monitor.data?.rows.find(row =>
        row.id === notice.studentId && row.canObserve);
    const roomOpen = Boolean(examId && params.get('room') === examId);
    function openRoom(studentId = null) {
        setInitialStudent(studentId);
        update({ room: examId });
    }
    function openNotice(row) {
        setNotice({ examId, classId, studentId: row.id, kind: 'reminder', text: '', messageId: window.crypto.randomUUID() });
    }
    async function sendNotice() {
        if (!recipient || !notice.text.trim()) return;
        setBusy(true);
        try {
            await coordinatorWorkspace('observerSend', { classId, examId, studentId: recipient.id,
                messageId: notice.messageId, kind: notice.kind, text: notice.text });
            setNotice(current => current?.messageId === notice.messageId ? null : current);
            message.success('Đã gửi tin nhắn vào màn hình thi');
        } catch (error) { message.error(errorText(error)); }
        finally { setBusy(false); }
    }
    return <Space direction="vertical" size="middle" className="cd-coordinator-stack">
        <DirectorySurface title="Học viên trong ca thi"
            summary={monitor.data && `${monitor.data.rows.length} học viên · ${monitor.data.rows.filter(row => row.canObserve).length} đang làm bài`} filterLabel="Bộ lọc ca thi" filters={<>
            {classFilter}
            <ModuleFilter value={module} modules={modulesIn(list.data?.rows)}
                onChange={value => { update({ module: value, exam: null, room: null }); setNotice(null); }} />
            <Filter label="Ca thi"><Select placeholder="Chọn ca thi" value={examId}
                options={options(exams, 'title')} onChange={value => { update({ exam: value, room: null }); setNotice(null); }} /></Filter>
        </>} actions={<>
            <Button type="primary" disabled={!examId || !monitor.data} onClick={() => openRoom()}>Phòng giám sát</Button>
            <Button icon={<ReloadOutlined />} onClick={() => { list.reload(); monitor.reload(); }}>Làm mới</Button>
            {params.has('exam') && monitor.error && <Button onClick={() => update({ exam: null })}>Chọn lại ca thi</Button>}
        </>}>
        {list.error && <Alert type="error" showIcon message={errorText(list.error)} />}
        <DataTable resource={examId ? monitor : { ...list, data: undefined }} empty="Bạn chưa được gắn làm giám thị cho ca thi nào ở lớp này" columns={[
            learnerColumn(photos),
            { title: 'Trạng thái', dataIndex: 'status', render: value => value === 'missing' ? 'Chưa vào thi' : statusTag(value) },
            { title: 'Cảnh báo', dataIndex: 'alerts' },
            { title: 'Hoạt động gần nhất', dataIndex: 'lastActive', render: formatDate },
            { title: 'Thao tác', render: (_, row) => row.canObserve && <Space wrap>
                <Button onClick={() => openRoom(row.id)}>Quan sát màn hình</Button>
                <Button onClick={() => openNotice(row)}>Nhắc / Cảnh báo</Button>
            </Space> },
        ]} />
        </DirectorySurface>
        {monitor.data && <div className="cd-assistant-exam-secondary">
            <DirectorySurface title="Cảnh báo gần đây">
            {monitor.data.events?.length ? <DataTable resource={monitor} dataSource={monitor.data.events} empty="Chưa có cảnh báo" columns={[
                { title: 'Thời điểm', dataIndex: 'date', render: formatDate }, learnerColumn(photos, row => row.studentId),
                { title: 'Loại', dataIndex: 'type', render: type => eventTypes[type] || 'Cảnh báo' },
                { title: 'Chi tiết', dataIndex: 'reason', render: reason => eventReasons[reason] || '—' },
            ]} /> : <p className="cd-assistant-empty-summary">Chưa có cảnh báo.</p>}
            </DirectorySurface>
            <DirectorySurface title="Yêu cầu hỗ trợ trong ca thi">
            {monitor.data.requests?.length ? <DataTable resource={monitor} dataSource={monitor.data.requests} empty="Chưa có yêu cầu hỗ trợ" columns={[
                learnerColumn(photos, row => row.studentId), { title: 'Nội dung', dataIndex: 'text' },
                { title: 'Trạng thái', dataIndex: 'status', render: statusTag },
            ]} expandable={{ rowExpandable: row => Boolean(row.replies.length),
                expandedRowRender: row => row.replies.map((item, index) =>
                    <Paragraph key={index} className="cd-preserve-lines">{item.text}</Paragraph>) }} /> : <p className="cd-assistant-empty-summary">Chưa có yêu cầu hỗ trợ.</p>}
            </DirectorySurface>
        </div>}
        {roomOpen && <AssistantExamRoom key={examId} title={exams.find(exam => exam.id === examId)?.title}
            classId={classId} examId={examId} resource={monitor} initialStudent={initialStudent}
            close={() => { setNotice(null); update({ room: null }); }} onMessage={openNotice}
            photos={photos} eventReasons={eventReasons} formatDate={formatDate} />}
        {recipient && <Modal open width={520} zIndex={5200} className="proctor-dialog em-panel-dialog"
            title={`Nhắn học viên · ${recipient.name}`} onCancel={() => setNotice(null)} onOk={sendNotice}
            cancelText="Đóng" okText="Gửi tin nhắn" confirmLoading={busy} okButtonProps={{ disabled: !notice.text.trim() }}>
            <Space direction="vertical" size="middle" className="cd-coordinator-stack">
                <Radio.Group aria-label="Loại tin nhắn" optionType="button" value={notice.kind}
                    onChange={event => setNotice({ ...notice, kind: event.target.value })}
                    options={[{ value: 'reminder', label: 'Nhắc nhở' }, { value: 'warning', label: 'Cảnh báo' }]} />
                <Input.TextArea aria-label="Nội dung tin nhắn" placeholder="Nội dung gửi vào màn hình thi"
                    maxLength={500} showCount rows={2} value={notice.text}
                    onChange={event => setNotice({ ...notice, text: event.target.value })} />
            </Space>
        </Modal>}
    </Space>;
}

function Accounts({ classId, className, classFilter, params, update }) {
    const { message, modal } = App.useApp();
    const search = params.get('q') || '';
    const { xl } = Grid.useBreakpoint();
    const result = useWorkspaceData('directory', { classId });
    const rows = result.data?.rows.filter(row => row.role === 'student' && [row.name, row.email]
        .some(value => (value || '').toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi'))));
    function confirmReset(row) {
        modal.confirm({ title: `Cấp lại mật khẩu cho ${row.name || 'tài khoản này'}?`,
            content: 'Campus sẽ gửi liên kết đặt mật khẩu đến email cá nhân đã lưu. Người dùng tự đặt mật khẩu qua liên kết này.',
            okText: 'Cấp lại và gửi email', cancelText: 'Hủy',
            async onOk() {
                try {
                    await coordinatorWorkspace('resetPassword', { classId, userId: row.id });
                    message.success('Đã gửi liên kết đặt mật khẩu đến email cá nhân.');
                } catch (error) { message.error(errorText(error)); }
            },
        });
    }
    const identity = row => <DirectoryIdentity name={row.name || row.email || 'Tài khoản'} photoURL={row.photoURL}>
        {row.email && <span>{row.email}</span>}
    </DirectoryIdentity>;
    const roleTag = row => <div className="accounts-tags">
        <Tag className="accounts-role" data-role={row.role}>{ROLE_LABELS[row.role] || row.role}</Tag>
    </div>;
    const links = row => <ul className="accounts-links"><li>{className || '—'}</li></ul>;
    const resetAction = row => <Space size={6} className="accounts-row-actions">{row.canReset
        ? <Button size="small" onClick={() => confirmReset(row)}>Đặt lại mật khẩu</Button>
        : <Text type="secondary">Chưa có email cá nhân</Text>}</Space>;
    const pagination = { pageSize: 12, hideOnSinglePage: true };
    const empty = 'Không tìm thấy tài khoản trong lớp này';
    return <DirectorySurface title="Danh sách tài khoản" filterLabel="Bộ lọc tài khoản"
        actions={<Button onClick={() => update({ view: 'tickets', class: classId, ticket: 'new' }, { replace: false })}>Phụ huynh nhờ hỗ trợ</Button>}
        summary={result.loading ? 'Đang tải danh sách…' : !result.error && `${rows?.length || 0} tài khoản`}
        filters={<>
            <label className="accounts-search">Tìm tài khoản
                <Input aria-label="Tìm tài khoản" allowClear placeholder="Tìm theo tên hoặc email" prefix={<SearchOutlined />}
                    value={search} onChange={event => update({ q: event.target.value || null })} />
            </label>
            {classFilter}
        </>}>
        {result.error ? <Alert showIcon type="error" message={errorText(result.error)}
            action={<Button size="small" onClick={result.reload}>Thử lại</Button>} />
            : <DirectoryResults mobile={!xl} loading={result.loading} rowKey="id" rows={rows || []} pagination={pagination} empty={empty}
                columns={directoryColumns({ identity, roles: roleTag, links, actions: resetAction })}
                renderCard={row => <DirectoryCard identity={identity(row)} roles={roleTag(row)} links={links(row)} actions={resetAction(row)} />} />}
    </DirectorySurface>;
}

function Handover({ lessonId, handover, onSaved, showForm }) {
    const { message } = App.useApp();
    const [busy, setBusy] = useState(false);
    const [form] = Form.useForm();
    const report = handover.report;
    const preparation = [['content', 'Nội dung cần dạy'], ['materials', 'Tài liệu và liên kết'], ['reminders', 'Lưu ý']]
        .filter(([key]) => handover.plan?.[key]);
    async function save(values) {
        setBusy(true);
        try {
            await coordinatorWorkspace('saveHandover', { lessonId, covered: values.covered, nextSteps: values.nextSteps || '' });
            message.success('Đã lưu bàn giao sau buổi dạy.');
            onSaved();
        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    return <>
        {preparation.length > 0 && <DirectorySurface title="Chuẩn bị buổi dạy">
            <dl className="cd-delegated-preparation">
                {preparation.map(([key, label]) => <div key={key}>
                    <dt>{label}</dt><dd className="cd-preserve-lines">{handover.plan[key]}</dd>
                </div>)}
            </dl>
        </DirectorySurface>}
        {handover.editable && showForm && <DirectorySurface title="Bàn giao sau buổi dạy"><Form className="cd-delegated-report" layout="vertical" form={form}
            initialValues={{ covered: report?.covered || '', nextSteps: report?.nextSteps || '' }} disabled={busy} onFinish={save}>
            <Form.Item name="covered" label="Nội dung đã dạy" rules={[{ required: true, whitespace: true }]}>
                <Input.TextArea maxLength={3000} rows={4} />
            </Form.Item>
            <Form.Item name="nextSteps" label="Việc cần xử lý tiếp"><Input.TextArea maxLength={2000} rows={3} /></Form.Item>
            <Button htmlType="submit" type="primary" loading={busy}>Lưu bàn giao</Button>
        </Form></DirectorySurface>}
    </>;
}

function AttendanceSheet({ lessonId, close, handoverOnly, openClassIn }) {
    const { message } = App.useApp();
    const detail = useWorkspaceData('attendanceDetail', { lessonId });
    const [marks, setMarks] = useState({});
    const [busy, setBusy] = useState(false);
    const lesson = detail.data?.lesson;
    const rows = detail.data?.rows || [];
    const effectiveStatus = row => marks[row.id] ? marks[row.id].status : row.status;
    const changes = rows.flatMap(row => marks[row.id] ? [marks[row.id]] : []);
    function mark(row, value) {
        setMarks(current => {
            const previous = current[row.id] ? current[row.id].previous : row.status;
            const status = value === 'unmarked' ? null : value;
            const next = { ...current };
            if (status === row.status) delete next[row.id];
            else next[row.id] = { studentId: row.id, previous, status };
            return next;
        });
    }
    async function save() {
        setBusy(true);
        try {
            await coordinatorWorkspace('saveAttendance', { lessonId, marks: changes });
            message.success('Đã lưu điểm danh.');
            close();
        } catch (error) {
            message.error(errorText(error));
            if (error.code === 'functions/permission-denied') close();
            else {
                if (error.code === 'functions/aborted') setMarks({});
                detail.reload();
            }
        } finally { setBusy(false); }
    }
    return <section className="cd-attendance-workspace">
        <AttendanceHeader title={handoverOnly ? 'Phiếu bàn giao' : 'Điểm danh buổi dạy thay'} onBack={close} busy={busy}
            details={lesson && [lesson.title, lesson.className, lesson.date?.split('-').reverse().join('/'),
                [lesson.startTime, lesson.endTime].filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}
            stats={lesson && !handoverOnly ? [['Học viên', rows.length],
                ['Đã điểm danh', `${rows.filter(effectiveStatus).length}/${rows.length}`]] : undefined}
            actions={<Space wrap>
                {lesson?.classIn && <Button disabled={busy} onClick={openClassIn}>Tài khoản ClassIn</Button>}
                {!handoverOnly && lesson?.open && <Button type="primary" onClick={save} loading={busy}
                    disabled={!changes.length}>Lưu điểm danh</Button>}
            </Space>} />
        {detail.error ? <Alert showIcon type="error" message={errorText(detail.error)}
            action={<Button onClick={detail.reload}>Thử lại</Button>} />
            : detail.loading ? <Card loading />
            : lesson && <>
                {!handoverOnly && <DirectorySurface title="Danh sách điểm danh"
                    summary={lesson.open ? undefined : lesson.canceled ? 'Buổi học đã hủy' : 'Chỉ có thể điểm danh trong ngày học theo giờ Việt Nam'}>
                    <DataTable resource={detail} pagination={{ pageSize: 20, hideOnSinglePage: true }}
                        empty="Buổi này chưa có học viên thuộc phạm vi phụ trách" columns={[
                            { title: 'Học viên', dataIndex: 'name',
                                render: (name, row) => <DirectoryIdentity name={name} photoURL={row.photoURL} /> },
                            { title: 'Trạng thái điểm danh', key: 'status', render: (_, row) => {
                                const status = effectiveStatus(row) || 'unmarked';
                                return lesson.open
                                    ? <Radio.Group aria-label={`Điểm danh ${row.name}`} value={status} optionType="button"
                                        className="cd-delegated-marks" disabled={busy} onChange={event => mark(row, event.target.value)}>
                                        {Object.entries(ATTENDANCE_LABELS).map(([key, label]) =>
                                            <Radio.Button key={key} value={key} data-mark={key}>{label}</Radio.Button>)}
                                    </Radio.Group>
                                    : <Tag className="cd-delegated-mark" data-mark={status}>{ATTENDANCE_LABELS[status]}</Tag>;
                            } },
                        ]} />
                </DirectorySurface>}
                <Handover lessonId={lessonId} handover={detail.data.handover} showForm={handoverOnly} onSaved={detail.reload} />
                {handoverOnly && !detail.data.handover.editable && <Alert type="info" showIcon message="Có thể ghi bàn giao từ ngày dạy." />}
            </>}
    </section>;
}

function ClassInCredentials({ lessonId }) {
    const { message } = App.useApp();
    const [account, setAccount] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        const hide = () => { if (document.hidden) setAccount(null); };
        document.addEventListener('visibilitychange', hide);
        return () => document.removeEventListener('visibilitychange', hide);
    }, []);
    async function reveal() {
        setBusy(true);
        setError('');
        try {
            const detail = await coordinatorWorkspace('attendanceClassIn', { lessonId, reveal: true });
            if (detail.account && !document.hidden) setAccount(detail.account);
            else setError('Tài khoản ClassIn hiện chưa mở cho buổi này.');
        } catch (failure) { setError(errorText(failure)); }
        finally { setBusy(false); }
    }
    async function copy(value, label) {
        try {
            await navigator.clipboard.writeText(value);
            message.success(`Đã sao chép ${label}.`);
        } catch { message.error('Trình duyệt chưa cho phép sao chép.'); }
    }
    return <>
        {error && <Alert showIcon type="error" message={error} />}
        {account ? <div className="cd-classin-credentials">
            <dl className="cd-delegated-preparation">
                {account.name && <div><dt>Tên tài khoản</dt><dd>{account.name}</dd></div>}
                <div><dt>Số điện thoại</dt><dd>{[account.countryCode, account.phone].filter(Boolean).join(' ')}</dd></div>
                <div><dt>Mật khẩu</dt><dd><code>{account.password}</code></dd></div>
            </dl>
            <Space wrap>
                <Button icon={<CopyOutlined />} onClick={() => copy(account.phone, 'số điện thoại')}>Sao chép số</Button>
                <Button icon={<CopyOutlined />} onClick={() => copy(account.password, 'mật khẩu')}>Sao chép mật khẩu</Button>
                <Button onClick={() => setAccount(null)}>Ẩn tài khoản</Button>
            </Space>
        </div> : <div className="cd-classin-credentials">
            <Button type="primary" loading={busy} onClick={reveal}>Hiện tài khoản</Button>
        </div>}
    </>;
}

function AttendanceClassIn({ lessonId, back }) {
    const result = useWorkspaceData('attendanceClassIn', { lessonId }, { poll: 10000 });
    const lesson = result.data?.lesson;
    const notes = {
        closed: 'Tài khoản ClassIn mở trong ngày dạy thay theo giờ Việt Nam.',
        unsupported: 'Tài khoản ClassIn chỉ áp dụng cho lớp Pathway.',
        unconfigured: 'Lớp này chưa có tài khoản ClassIn. Hãy báo Admintration.',
    };
    return <section className="cd-attendance-workspace">
        <AttendanceHeader title="Tài khoản ClassIn" onBack={back}
            details={lesson && [lesson.className, lesson.title, lessonDate(lesson.date)].filter(Boolean).join(' · ')} />
        <DirectorySurface title="Đăng nhập để dạy thay">
            {result.error ? <Alert type="error" showIcon message={errorText(result.error)} action={<Button onClick={result.reload}>Thử lại</Button>} />
                : result.loading ? <Card loading />
                : result.data?.state === 'available' ? <ClassInCredentials lessonId={lessonId} />
                : <Alert type="info" showIcon message={notes[result.data?.state]} />}
        </DirectorySurface>
    </section>;
}

function Attendance({ params, update, scope }) {
    const list = useWorkspaceData('attendanceLessons', {}, { scope });
    const module = params.get('module');
    const lessonId = params.get('lesson');
    const rows = list.data?.rows.filter(row => !module || String(row.module) === module);
    const close = () => { update({ lesson: null, sheet: null }); list.reload(); };
    if (lessonId && params.get('sheet') === 'classin') return <AttendanceClassIn key={lessonId} lessonId={lessonId} back={close} />;
    if (lessonId) return <AttendanceSheet key={lessonId} lessonId={lessonId}
        openClassIn={() => update({ sheet: 'classin' }, { replace: false })}
        handoverOnly={params.get('sheet') === 'handover'} close={close} />;
    return <DirectorySurface title="Danh sách buổi dạy thay" summary={list.loading ? undefined : `${rows?.length || 0} buổi được phân công`} filterLabel="Bộ lọc buổi dạy thay"
        filters={<ModuleFilter value={module} modules={modulesIn(list.data?.rows)}
            onChange={value => update({ module: value, lesson: null, sheet: null })} />}
        actions={<Button icon={<ReloadOutlined />} onClick={list.reload}>Làm mới</Button>}>
        <DataTable resource={list} dataSource={rows || []} empty="Chưa có buổi dạy thay trong mục này" columns={[
            { title: 'Lớp học', dataIndex: 'className' },
            { title: 'Buổi học', render: (_, row) => [row.module && `HP ${row.module}`, row.title].filter(Boolean).join(' · ') },
            { title: 'Lịch học', render: (_, row) => [lessonDate(row.date), [row.startTime, row.endTime].filter(Boolean).join('–')].filter(Boolean).join(' · ') },
            { title: 'Điểm danh', render: (_, row) => <Button type={row.open ? 'primary' : 'default'} onClick={() => update({ lesson: row.id, sheet: null })}>
                {row.canceled ? 'Xem buổi đã hủy' : row.open ? 'Mở điểm danh' : 'Xem buổi học'}
            </Button> },
            { title: 'Bàn giao', render: (_, row) => <Button onClick={() => update({ lesson: row.id, sheet: 'handover' })}>Mở phiếu bàn giao</Button> },
            { title: 'ClassIn', render: (_, row) => row.classIn && !row.canceled
                ? <Button onClick={() => update({ lesson: row.id, sheet: 'classin' }, { replace: false })}>Tài khoản ClassIn</Button> : '—' },
        ]} />
    </DirectorySurface>;
}

function Learners({ classId, className, params, update, classFilter, photos }) {
    const { modal, message } = App.useApp();
    const directory = useWorkspaceData('directory', { classId });
    const studentId = params.get('student');
    const showClass = params.get('detail') === 'class';
    const profile = useWorkspaceData('classProfile', { classId }, { enabled: showClass });
    const openClass = () => update({ class: classId, detail: 'class' }, { replace: false });
    const students = directory.data?.rows.filter(row => row.role === 'student') || [];
    const learner = students.find(row => row.id === studentId);
    const work = useWorkspaceData('studentWork', { classId, studentId }, { enabled: Boolean(learner) });
    const filter = params.get('workStatus') || 'Cần nhắc';
    function remind(row) {
        modal.confirm({ title: `Nhắc ${learner.name} hoàn thành bài?`, content: row.title,
            okText: 'Gửi thông báo', cancelText: 'Hủy', async onOk() {
                try {
                    const { sent } = await coordinatorWorkspace('studentReminder', { classId, studentId, workId: row.id, kind: row.kind });
                    if (sent) message.success('Đã gửi thông báo trong Campus.');
                    else message.info('Bài này đã được nhắc hôm nay.');
                    work.reload();
                } catch (error) { message.error(errorText(error)); }
            } });
    }
    if (showClass) return <section className="cd-attendance-workspace">
        <AttendanceHeader title={profile.data?.name || className || 'Thông tin lớp'} details="Thông tin lớp học"
            onBack={() => update({ detail: null })} />
        {profile.error ? <Alert type="error" showIcon message={errorText(profile.error)} action={<Button onClick={profile.reload}>Thử lại</Button>} />
            : profile.loading ? <Card loading />
            : profile.data && <ClassProfile classroom={profile.data.classroom} subjectName={profile.data.subjectName}
                teachers={profile.data.teachers} assignedStudentCount={profile.data.studentCount} />}
    </section>;
    if (!learner) return <DirectorySurface title="Danh sách học viên" summary={directory.loading ? undefined : `${students.length} học viên phụ trách`}
        actions={<Button onClick={openClass}>Thông tin lớp</Button>} filters={classFilter} filterLabel="Bộ lọc học viên">
        <DataTable resource={directory} dataSource={students} empty="Chưa có học viên được phân công"
            columns={[learnerColumn(photos), { title: 'Lớp học', render: () => className },
                { title: 'Thao tác', render: (_, row) => <Button onClick={() => update({ class: classId, student: row.id }, { replace: false })}>Xem tiến độ</Button> }]} />
    </DirectorySurface>;
    return <DirectorySurface title={<PersonLabel name={learner.name} photoURL={photos[learner.id]} size={44} />} filterLabel="Bộ lọc tiến độ"
        summary={className} actions={<>
            <Button onClick={openClass}>Thông tin lớp</Button>
            <Button icon={<ArrowLeftOutlined aria-hidden="true" />} onClick={() => update({ student: null, workStatus: null })}>Về danh sách</Button>
        </>}
        filters={<Filter label="Trạng thái công việc"><Select value={filter}
            onChange={value => update({ workStatus: value === 'Cần nhắc' ? null : value })}
            options={['Cần nhắc', 'Tất cả', 'Đã nộp'].map(value => ({ value, label: value }))} /></Filter>}>
        <DataTable resource={work} dataSource={(work.data?.rows || []).filter(row =>
            filter === 'Tất cả' || (filter === 'Đã nộp' ? row.status === 'Đã nộp' : row.status !== 'Đã nộp'))}
            rowKey={row => row.kind + row.id} empty="Không có công việc ở trạng thái này" columns={[
                { title: 'Loại', dataIndex: 'kind' }, { title: 'Nội dung', dataIndex: 'title' },
                { title: 'Học phần', dataIndex: 'module' }, { title: 'Hạn', dataIndex: 'due', render: formatDate },
                { title: 'Trạng thái', dataIndex: 'status', render: value => <Tag color={value === 'Quá hạn' ? 'error' : undefined}>{value}</Tag> },
                { title: 'Thao tác', render: (_, row) => row.status !== 'Đã nộp' && <Button onClick={() => remind(row)}>Nhắc học viên</Button> },
            ]} />
    </DirectorySurface>;
}

function Workspace({ staff }) {
    const { userData, allClasses, allUsers } = useAuth();
    const profile = userData.firestore;
    const assignedIds = profile.status !== 'inactive' && Array.isArray(profile.coordinatorClassIds) ? profile.coordinatorClassIds : [];
    const scope = JSON.stringify([assignedIds, profile.coordinatorStudentIds ?? null]);
    const [params, setParams] = useSearchParams();
    const rawView = coordinatorView(params);
    const admin = hasRole(profile, 'admin');
    const staffViews = admin ? ['follow-up', 'parent-drafts', 'tickets'] : ['follow-up', 'parent-drafts'];
    const view = staff && !staffViews.includes(rawView) ? 'follow-up' : rawView;
    const attendance = view === 'attendance';
    const activeItem = coordinatorItems.find(item => item.key === view);
    const classes = useWorkspaceData('classes', {}, { scope, enabled: !staff && !attendance });
    const caseId = view === 'cases' && !params.has('class') ? params.get('case') : null;
    const location = useWorkspaceData('caseLocation', { caseId }, { enabled: Boolean(caseId), scope });
    const requestedClass = params.get('class') || location.data?.classId;
    const staffClasses = staff ? (allClasses || []).filter(row => hasRole(profile, 'admin')
        || row.teacherId === userData.auth.uid || row.teacherIds?.includes(userData.auth.uid)) : [];
    const allowedClasses = staff ? staffClasses.map(row => ({ id: row.key, name: row.className || row.name || row.key }))
        : classes.data?.rows.filter(row => assignedIds.includes(row.id)) || [];
    const classroomChoice = allowedClasses.find(row => row.id === requestedClass) || allowedClasses[0];
    const classId = classroomChoice?.id;
    const Component = { learners: Learners, tickets: SupportTickets, results: Results, reports: Reports, cases: Cases, certificates: Certificates, monitor: Monitor, accounts: Accounts, 'follow-up': FollowUpList, 'parent-drafts': ParentDraftList }[view];

    function update(fields, { replace = true } = {}) {
        setParams(previous => {
            const next = new URLSearchParams(previous);
            for (const [key, value] of Object.entries(fields)) {
                if (value == null) next.delete(key);
                else next.set(key, value);
            }
            return next;
        }, { replace });
    }
    function selectClass(value) {
        update({ class: value, target: null, ticket: null, draft: null, editDraft: null, certificateRequest: null, work: null, report: null, case: null, exam: null, room: null, module: null, student: null, workStatus: null, detail: null });
    }

    const classFilter = <Filter label={staff ? 'Lớp học' : 'Lớp được phân công'}>
        <Select showSearch optionFilterProp="label" value={classId} loading={classes.loading}
            placeholder="Chọn lớp" options={options(allowedClasses)} onChange={selectClass} />
    </Filter>;
    const portraits = useWorkspaceData('portraits', { classId }, {
        scope, enabled: Boolean(classId && !staff && !attendance && view !== 'accounts'),
    });
    const photos = portraits.data?.photos || NO_PHOTOS;
    const requestDetail = ['target', 'ticket', 'draft', 'certificateRequest'].some(key => params.has(key));
    return <div className={`accounts-directory cd-coordinator${staff ? '' : ' cd-assistant-workspace'}`}>
        {staff && !requestDetail && <div className="cd-control-panel cd-coordinator-tools">
            <Button type={view === 'follow-up' ? 'primary' : 'default'} onClick={() => update({ view: 'follow-up' })}>Danh sách theo học phần</Button>
            {admin && <Button type={view === 'tickets' ? 'primary' : 'default'} onClick={() => update({ view: 'tickets' })}>Duyệt phiếu hỗ trợ</Button>}
            <Button type={view === 'parent-drafts' ? 'primary' : 'default'} onClick={() => update({ view: 'parent-drafts' })}>Duyệt nháp gửi phụ huynh</Button>
        </div>}
        {attendance ? <Attendance params={params} update={update} scope={scope} />
            : classes.error ? <Alert showIcon type="error" message={errorText(classes.error)}
                action={<Button onClick={classes.reload}>Thử lại</Button>} />
            : classes.loading || location.loading ? <Card loading />
            : !classId ? <DirectorySurface title={activeItem.label}>
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Tài khoản này chưa được phân công lớp." />
            </DirectorySurface>
            : <Component key={`${scope}|${classId}|${view}`} classId={classId} params={params} update={update} classFilter={classFilter} className={classroomChoice.name} photos={photos}
                staff={staff} classroom={staffClasses.find(row => row.key === classId)} users={allUsers || []} user={userData}
                useData={useWorkspaceData} DataTable={DataTable} ModuleFilter={ModuleFilter} />}
    </div>;
}

export default function CoordinatorWorkspacePage({ staff = false }) {
    const { userData } = useAuth();
    const allowed = staff ? hasRole(userData?.firestore, ['teacher', 'admin']) : isCoordinatorOnly(userData?.firestore);
    return allowed ? <Workspace staff={staff} /> : <Navigate to="/" replace />;
}
