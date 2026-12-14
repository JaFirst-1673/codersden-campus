import { PersonLabel } from './common/PersonAvatar';
import React, { useRef, useState } from 'react';
import { Alert, App, Button, Form, Input, Select, Space, Tag } from 'antd';
import { Link } from 'react-router-dom';
import { coordinatorWorkspace } from '../services/firebase/coordinatorWorkspace';
import { AuditOutlined, CustomerServiceOutlined, FormOutlined } from '../theme/outlinedIcons';
import { RequestWorkspace } from './common/CaseWorkspace';
import CaseJournalEntry from './common/CaseJournalEntry';
import { DirectorySurface } from './common/DirectorySurface';
import { getRoles, isCoordinatorOnly } from '../utils/roles';

const limits = { subject: 140, body: 3500 };
const assignedTeacher = (classroom, uid) => classroom?.teacherId === uid || classroom?.teacherIds?.includes(uid);
const draftStatus = { pending: 'Chờ Teacher duyệt', rejected: 'Đã trả lại', sending: 'Đang gửi', sent: 'Đã gửi',
    delivery_unknown: 'Chưa xác nhận gửi' };
const learnerIdentity = (name, studentId, photos) =>
    <PersonLabel name={name || 'Học viên'} photoURL={photos[studentId]} size={32} />;
const nameOption = row => ({ value: row.id, label: row.name || row.id });

export function FollowUpList({ classId, classroom, staff, users, params, update, useData, DataTable, ModuleFilter, classFilter, photos = {} }) {
    const { message } = App.useApp();
    const module = params.get('module');
    const result = useData('followUpSignals', { classId, module });
    const targetId = params.get('target');
    const target = result.data?.rows.find(row => row.id === targetId);
    const close = () => update({ target: null });
    const [busy, setBusy] = useState(false);
    const people = staff ? users.filter(user => user.status !== 'inactive' && (isCoordinatorOnly(user)
        ? user.coordinatorClassIds?.includes(classId)
        : getRoles(user).includes('teacher') && assignedTeacher(classroom, user.key)))
        .map(user => ({ value: user.key, label: user.displayName || user.name || user.key })) : [];
    async function save(fields) {
        setBusy(true);
        try {
            await coordinatorWorkspace('followUpAssign', { classId, module: result.data?.module, studentId: target.id, ...fields });
            message.success('Đã phân công theo dõi.');
            result.reload();
            close();
        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    if (targetId) {
        if (!target) return <RequestMissing title="Theo dõi học viên" resource={result} close={close} />;
        const fields = [['Học viên', learnerIdentity(target.name, target.id, photos)], ['Học phần', result.data?.module], ['Vắng liên tiếp', target.absences],
            ['Bài quá hạn', target.missing], ['Điểm thấp', target.low], ['Người theo dõi', target.followUp?.name || 'Chưa phân công']];
        if (!staff) return <SupportTicketForm key={targetId} classId={classId} target={target} module={result.data?.module}
            fields={fields} close={close} onSaved={ticket => update({ view: 'tickets', class: classId, target: null, ticket })} />;
        return <RequestWorkspace title={`Theo dõi ${target.name}`} icon={CustomerServiceOutlined} onBack={close} fields={fields}
            composer={<Form layout="vertical" onFinish={save} disabled={busy}>
                <Form.Item name="responsibleId" label="Người theo dõi" rules={[{ required: true, message: 'Chọn người theo dõi.' }]}>
                    <Select showSearch optionFilterProp="label" options={people} />
                </Form.Item>
                <Form.Item name="note" label="Nội dung cần hỗ trợ"><Input.TextArea rows={3} maxLength={1500} /></Form.Item>
                <Button htmlType="submit" type="primary" loading={busy}>Lưu phân công</Button>
            </Form>} />;
    }
    return <DirectorySurface title="Danh sách theo dõi" filterLabel="Bộ lọc theo dõi" summary="Từ 2 buổi vắng liên tiếp, có bài quá hạn hoặc có điểm đã công bố từ 50% trở xuống."
        filters={<>{classFilter}<ModuleFilter value={module || result.data?.module?.toString()} modules={result.data?.modules}
            allowAll={false} onChange={value => update({ module: value })} /></>}
        actions={<Button onClick={result.reload}>Làm mới</Button>}>
        <DataTable resource={result} empty="Chưa có học viên cần theo dõi trong học phần này" columns={[
            { title: 'Học viên', dataIndex: 'name', render: (name, row) => learnerIdentity(name, row.id, photos) },
            { title: 'Vắng liên tiếp', dataIndex: 'absences' },
            { title: 'Bài quá hạn', dataIndex: 'missing' },
            { title: 'Điểm thấp', dataIndex: 'low' },
            { title: 'Người theo dõi', render: (_, row) => row.followUp?.name || 'Chưa phân công' },
            { title: 'Thao tác', render: (_, row) => <Space>
                {staff && row.followUp && <Link to={`/interventions/${row.followUp.id}`}>Mở hồ sơ</Link>}
                {!staff && <Button onClick={() => update({ target: row.id, class: classId, module: result.data?.module }, { replace: false })}>Yêu cầu hỗ trợ</Button>}
                {staff && <Button onClick={() => update({ target: row.id, class: classId, module: result.data?.module }, { replace: false })}>{row.followUp ? 'Phân công lại' : 'Phân công'}</Button>}
            </Space> },
        ]} />
    </DirectorySurface>;
}

function DraftForm({ classId, previous, close, onSaved, useData }) {
    const { message } = App.useApp();
    const [form] = Form.useForm();
    const directory = useData('directory', { classId });
    const [busy, setBusy] = useState(false);
    const lastRequest = useRef(null);
    async function save(fields) {
        const key = JSON.stringify(fields);
        if (lastRequest.current?.key !== key) lastRequest.current = { key, id: crypto.randomUUID() };
        setBusy(true);
        try {
            await coordinatorWorkspace('parentDraftSubmit', { classId, ...fields, requestId: lastRequest.current.id });
            message.success('Đã chuyển bản nháp cho Teacher duyệt.');
            onSaved();
            close();
        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    return <RequestWorkspace title="Soạn nháp gửi phụ huynh" icon={FormOutlined} onBack={close} information={<>
        {directory.error && <Alert type="error" showIcon message={directory.error.message} />}
        <Form form={form} layout="vertical" disabled={busy} initialValues={previous} onFinish={save}>
            <Form.Item name="studentId" label="Học viên" rules={[{ required: true }]}>
                <Select showSearch optionFilterProp="label" loading={directory.loading}
                    options={directory.data?.rows.filter(row => row.role === 'student').map(nameOption)} />
            </Form.Item>
            <Form.Item name="subject" label="Tiêu đề" rules={[{ required: true, whitespace: true }]}><Input maxLength={limits.subject} /></Form.Item>
            <Form.Item name="body" label="Nội dung" rules={[{ required: true, whitespace: true }]}>
                <Input.TextArea maxLength={limits.body} rows={6} showCount />
            </Form.Item>
            <Button htmlType="submit" type="primary" loading={busy}>Chuyển Teacher duyệt</Button>
        </Form>
    </>} />;
}

export function ParentDraftList({ classId, classroom, staff, user, useData, DataTable, classFilter, params, update, photos = {} }) {
    const { message } = App.useApp();
    const result = useData('parentDrafts', { classId });
    const draftId = params.get('draft');
    const review = result.data?.rows.find(row => row.id === draftId);
    const close = () => update({ draft: null, editDraft: null });
    const [busy, setBusy] = useState(false);
    const canReview = staff && assignedTeacher(classroom, user.auth.uid) && getRoles(user.firestore).includes('teacher');
    const recipients = useData('parentDraftRecipients', { classId, studentId: review?.studentId },
        { enabled: Boolean(canReview && review?.studentId && review.status === 'pending' && !review.parentId) });
    const [choice, setChoice] = useState(null);
    const parentId = review?.parentId || (choice?.draftId === draftId ? choice?.parentId : undefined);
    async function decide(decision, reason = '') {
        setBusy(true);
        try {
            const { status } = await coordinatorWorkspace('parentDraftReview', { classId, draftId: review.id, decision, reason, ...(parentId && { parentId }) });
            if (status === 'delivery_unknown') message.warning('Chưa xác nhận được thư đã đến hệ thống gửi.');
            else message.success(draftStatus[status] || 'Đã cập nhật bản nháp.');
            result.reload();

        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    if (draftId) {
        if (!staff && (draftId === 'new' || (params.has('editDraft') && review?.status === 'rejected'))) {
            const previous = review && { studentId: review.studentId, subject: review.subject, body: review.body };
            return <DraftForm key={draftId} classId={classId} previous={previous} close={close} onSaved={result.reload} useData={useData} />;
        }
        if (!review) return <RequestMissing title="Bản nháp gửi phụ huynh" resource={result} close={close} />;
        return <RequestWorkspace title={review.subject} icon={FormOutlined} onBack={close}
            fields={[[ 'Học viên', learnerIdentity(review.studentName, review.studentId, photos) ], ...(staff && review.parentName ? [['Phụ huynh nhận thư', review.parentName]] : []), ['Người soạn', review.authorName],
                ['Ngày tạo', requestDate(review.date)], ['Trạng thái', draftStatus[review.status]]]}
            actions={!staff && review.status === 'rejected' && <Button onClick={() => update({ editDraft: '1' })}>Sửa để gửi lại</Button>}
            journal={<><RequestEntry name={review.authorName} note={review.body} date={review.date} />
                {review.reason && <RequestEntry name="Lý do trả lại" note={review.reason} />}</>}
            composer={canReview && review.status === 'pending' && <>
                {!review.parentId && <Select aria-label="Phụ huynh nhận thư" placeholder="Chọn phụ huynh nhận thư"
                    value={parentId} loading={recipients.loading} disabled={busy} style={{ width: '100%', marginBottom: 12 }}
                    options={recipients.data?.rows.map(nameOption)}
                    notFoundContent={recipients.error?.message || 'Chưa có người nhận hợp lệ'}
                    onChange={value => setChoice({ draftId, parentId: value })} />}
                <ReviewActions key={draftId} busy={busy} onDecision={decide} approveDisabled={!parentId}
                    approveLabel="Duyệt và gửi email" rejectLabel="Trả lại" reasonLabel="Lý do trả lại" />
            </>} />;
    }
    return <DirectorySurface title="Danh sách bản nháp" filters={classFilter} filterLabel="Bộ lọc bản nháp" actions={<>
        {!staff && <Button type="primary" onClick={() => update({ draft: 'new', class: classId }, { replace: false })}>Soạn nháp</Button>}
        <Button onClick={result.reload}>Làm mới</Button>
    </>}>
        <DataTable resource={result} empty="Chưa có bản nháp gửi phụ huynh" columns={[
            { title: 'Học viên', dataIndex: 'studentName', render: (name, row) => learnerIdentity(name, row.studentId, photos) },
            { title: 'Tiêu đề', dataIndex: 'subject' },
            { title: 'Người soạn', dataIndex: 'authorName' },
            { title: 'Trạng thái', dataIndex: 'status', render: status => <Tag color={status === 'sent' ? 'success' : undefined}>{draftStatus[status]}</Tag> },
            { title: 'Thao tác', render: (_, row) => <Space>
                <Button onClick={() => update({ draft: row.id, class: classId }, { replace: false })}>
                    {canReview && row.status === 'pending' ? 'Xem và duyệt' : 'Xem'}
                </Button>
            </Space> },
        ]} />
    </DirectorySurface>;
}

function SupportTicketForm({ classId, target, module, fields, close, onSaved }) {
    const { message } = App.useApp();
    const [busy, setBusy] = useState(false);
    async function submit({ note }) {
        setBusy(true);
        try {
            const ticket = await coordinatorWorkspace('supportRequest', { classId, studentId: target.id, module, note });
            message.success('Phiếu hỗ trợ đã chuyển Admintration duyệt.');
            onSaved(ticket.id);
        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    return <RequestWorkspace title="Yêu cầu hỗ trợ" icon={CustomerServiceOutlined} onBack={close} fields={fields} composer={
        <Form onFinish={submit} layout="vertical" disabled={busy}>
            <Form.Item name="note" label="Nội dung cần hỗ trợ" rules={[{ required: true, whitespace: true }]}>
                <Input.TextArea rows={4} maxLength={1500} />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={busy}>Gửi duyệt</Button>
        </Form>
    } />;
}

function ParentInquiryForm({ classId, useData, close, onSaved }) {
    const { message } = App.useApp();
    const directory = useData('directory', { classId });
    const [busy, setBusy] = useState(false);
    const request = useRef(null);
    async function submit(fields) {
        const key = JSON.stringify(fields);
        if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
        setBusy(true);
        try {
            const ticket = await coordinatorWorkspace('supportRequest', {
                classId, kind: 'parent_inquiry', requestId: request.current.id, ...fields,
            });
            message.success('Đã gửi phiếu cho Admintration.');
            onSaved(ticket.id);
        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    return <RequestWorkspace title="Phụ huynh nhờ hỗ trợ" icon={CustomerServiceOutlined} onBack={close}
        information={<>
            {directory.error && <Alert type="error" showIcon message={directory.error.message} />}
            <Form layout="vertical" onFinish={submit} disabled={busy}>
                <Form.Item name="studentId" label="Học viên" rules={[{ required: true }]}>
                    <Select showSearch optionFilterProp="label" loading={directory.loading}
                        options={directory.data?.rows.filter(row => row.role === 'student').map(nameOption)} />
                </Form.Item>
                <Form.Item name="subject" label="Tiêu đề" rules={[{ required: true, whitespace: true }]}>
                    <Input maxLength={140} />
                </Form.Item>
                <Form.Item name="note" label="Nội dung phụ huynh cần hỗ trợ" rules={[{ required: true, whitespace: true }]}>
                    <Input.TextArea rows={4} maxLength={1500} />
                </Form.Item>
                <Button type="primary" htmlType="submit" loading={busy}>Gửi Admintration</Button>
            </Form>
        </>} />;
}

function ParentInquiryResolution({ busy, onDecision }) {
    return <Form layout="vertical" disabled={busy} onFinish={({ response }) => onDecision('resolve', response)}>
        <Form.Item name="response" label="Kết quả xử lý" rules={[{ required: true, whitespace: true }]}>
            <Input.TextArea rows={3} maxLength={1500} />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={busy}>Lưu kết quả và đóng phiếu</Button>
    </Form>;
}

export function SupportTickets({ classId, user, staff, useData, DataTable, classFilter, params, update, photos = {} }) {
    const { message } = App.useApp();
    const result = useData('supportTickets', { classId });
    const ticketId = params.get('ticket');
    const ticket = result.data?.rows.find(row => row.id === ticketId);
    const close = () => update({ ticket: null });
    const [busy, setBusy] = useState(false);
    const canReview = staff && getRoles(user.firestore).includes('admin');
    const labels = { pending: 'Chờ duyệt', approved: 'Đã giao TA', rejected: 'Đã từ chối', resolved: 'Đã xử lý' };
    const labelFor = row => row.kind === 'parent_inquiry' && row.status === 'pending' ? 'Chờ Admintration xử lý' : labels[row.status];
    async function decide(decision, reason = '') {
        setBusy(true);
        try {
            const reviewed = await coordinatorWorkspace('supportReview', { classId, ticketId: ticket.id, decision, reason });
            message.success(labels[reviewed.status] || 'Đã xử lý phiếu.');
            result.reload();

        } catch (error) { message.error(error.message); }
        finally { setBusy(false); }
    }
    const casePath = id => staff ? `/interventions/${encodeURIComponent(id)}` :
        `/coordinator?view=cases&class=${encodeURIComponent(classId)}&case=${encodeURIComponent(id)}`;
    if (ticketId === 'new' && !staff) return <ParentInquiryForm classId={classId} close={close} useData={useData}
        onSaved={id => { result.reload(); update({ ticket: id }); }} />;
    if (ticketId) {
        if (!ticket) return <RequestMissing title="Phiếu hỗ trợ" resource={result} close={close} />;
        const parentInquiry = ticket.kind === 'parent_inquiry';
        return <RequestWorkspace title={parentInquiry ? ticket.subject : 'Phiếu hỗ trợ'} icon={AuditOutlined} onBack={close}
            fields={[[ 'Học viên', learnerIdentity(ticket.studentName, ticket.studentId, photos) ],
                parentInquiry ? ['Loại phiếu', 'Phụ huynh nhờ hỗ trợ'] : ['Học phần', ticket.module],
                ['Người gửi', ticket.requesterName], ['Ngày gửi', requestDate(ticket.date)], ['Trạng thái', labelFor(ticket)]]}
            actions={ticket.caseId && <Link to={casePath(ticket.caseId)}>Mở hồ sơ</Link>}
            journal={<><RequestEntry name={ticket.requesterName} note={ticket.note} date={ticket.date} />
                {ticket.reason && <RequestEntry name={ticket.status === 'resolved' ? 'Kết quả xử lý của Admintration' : 'Lý do từ chối'} note={ticket.reason} />}
                {ticket.status === 'approved' && <Alert type="success" showIcon message="Phiếu đã được duyệt và giao cho Teacher Assistant." />}</>}
            composer={canReview && ticket.status === 'pending' && (parentInquiry
                ? <ParentInquiryResolution key={ticket.id} busy={busy} onDecision={decide} />
                : <ReviewActions key={ticket.id} busy={busy} onDecision={decide}
                    approveLabel="Duyệt và giao TA" rejectLabel="Từ chối" reasonLabel="Lý do từ chối" />)} />;
    }
    return <DirectorySurface title="Danh sách phiếu hỗ trợ" filters={classFilter} filterLabel="Bộ lọc phiếu hỗ trợ"
        actions={!staff && <Button type="primary" onClick={() => update({ ticket: 'new', class: classId }, { replace: false })}>Phụ huynh nhờ hỗ trợ</Button>}>
        <DataTable resource={result} empty="Chưa có phiếu hỗ trợ" columns={[
            { title: 'Học viên', dataIndex: 'studentName', render: (name, row) => learnerIdentity(name, row.studentId, photos) },
            { title: 'Yêu cầu', render: (_, row) => row.kind === 'parent_inquiry' ? row.subject : `Hỗ trợ học tập · Học phần ${row.module}` },
            { title: 'TA gửi phiếu', dataIndex: 'requesterName' },
            { title: 'Trạng thái', render: (_, row) => <Tag>{labelFor(row)}</Tag> },
            { title: 'Thao tác', render: (_, row) => <Space>
                <Button onClick={() => update({ ticket: row.id, class: classId }, { replace: false })}>Xem phiếu</Button>
                {row.caseId && <Link to={casePath(row.caseId)}>Mở hồ sơ</Link>}
            </Space> },
        ]} />
    </DirectorySurface>;
}

const requestDate = value => value ? new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
}).format(value) : '—';

function RequestEntry({ name, note, date }) {
    return <CaseJournalEntry plain log={{ createdBy: name, note: note || '—', createdAt: date }} />;
}

function RequestMissing({ title, resource, close }) {
    return <RequestWorkspace title={title} icon={AuditOutlined} onBack={close} information={
        resource.loading ? <p role="status">Đang tải…</p> : <Alert showIcon type={resource.error ? 'error' : 'info'}
            message={resource.error?.message || 'Không tìm thấy yêu cầu trong lớp này.'}
            action={resource.error && <Button onClick={resource.reload}>Thử lại</Button>} />
    } />;
}

function ReviewActions({ busy, onDecision, approveLabel, rejectLabel, reasonLabel, approveDisabled }) {
    const [reason, setReason] = useState('');
    return <Space direction="vertical" className="cd-coordinator-stack">
        <label>{reasonLabel}<Input.TextArea rows={2} disabled={busy} maxLength={1500}
            value={reason} onChange={event => setReason(event.target.value)} /></label>
        <Space wrap>
            <Button disabled={busy || !reason.trim()} onClick={() => onDecision('reject', reason)}>{rejectLabel}</Button>
            <Button type="primary" loading={busy} disabled={approveDisabled} onClick={() => onDecision('approve')}>{approveLabel}</Button>
        </Space>
    </Space>;
}
