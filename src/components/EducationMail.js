import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Radio, Select, Spin } from 'antd';
import { MailOutlined, SearchOutlined } from '@ant-design/icons';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { useAuth } from '../context/UserContext';
import { PersonLabel } from './common/PersonAvatar';
import './educationMail.css';

const invoke = (payload, timeout) => httpsCallable(getFunctions(), 'educationMail', { timeout })(payload).then(result => result.data);

const eligibleReasons = {
    assignment: 'Chưa nộp bài tập',
    assignmentGrade: 'Điểm bài tập đã công bố',
    exam: 'Chưa nộp bài thi',
    examGrade: 'Điểm bài thi đã công bố',
    report: 'Báo cáo đã công bố',
    reportSignatureReminder: 'Báo cáo đang chờ xác nhận',
    attendance: 'Vượt mức 2 buổi vắng',
    riskWarning: 'Có tín hiệu cần theo dõi',
    pcapInactivity: 'Đủ điều kiện nhắc ôn tập',
    pcapMockReminder: 'Chưa nộp đề thi thử đã chọn',
    pcapMockGrade: 'Có lượt thi thử đã nộp',
    projectBrief: 'Có thể gửi đề và phân công',
    projectReminder: 'Chưa nộp đồ án',
    projectGrade: 'Kết quả đã công bố',
    projectOverdue: 'Đã quá hạn và còn phần chưa hoàn thành',
};

const pcapIcons = { pcapInactivity: 'attendance', pcapMockReminder: 'exam', pcapMockGrade: 'examGrade' };
const workReminderKinds = new Set(['assignment', 'exam', 'projectReminder', 'projectOverdue', 'reportSignatureReminder']);

export function EducationMailIcon({ kind }) {
    if (!Object.hasOwn(eligibleReasons, kind)) return <MailOutlined aria-hidden="true" />;
    return <img src={`/brand/mail-icons/${kind.startsWith('project') ? 'project' : kind === 'riskWarning' ? 'attendance'
        : kind === 'reportSignatureReminder' ? 'report' : pcapIcons[kind] || kind}.png`} width="20" height="20"
        className="education-mail-kind-icon" alt="" aria-hidden="true" />;
}

const failureMessages = {
    authentication: 'Gmail từ chối xác thực tài khoản gửi. Cần cập nhật mật khẩu ứng dụng Gmail.',
    connection: 'Chưa kết nối được với máy chủ Gmail.',
    temporary: 'Gmail đang tạm hạn chế gửi. Vui lòng thử lại sau.',
    recipient: 'Gmail từ chối địa chỉ người nhận.',
    delivery: 'Máy chủ Gmail không chấp nhận email.',
    reportShare: 'Chưa tạo được liên kết công khai của báo cáo. Hãy kiểm tra trạng thái công bố và thử lại.',
};

const sentDate = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});

export function EducationMailDialog({ kind, resourceId, initialStudentId, initialStudentIds, paperKey, onClose }) {
    const allUsers = useAuth()?.allUsers;
    const [preview, setPreview] = useState(null);
    const [audience, setAudience] = useState('students');
    const [error, setError] = useState('');
    const [selected, setSelected] = useState([]);
    const [search, setSearch] = useState('');
    const [summary, setSummary] = useState(null);
    const [sending, setSending] = useState(false);
    const pending = useRef(false);
    const requestId = useRef(null);
    const [previewChoice, setPreviewChoice] = useState(null);
    const [studentPreview, setStudentPreview] = useState(null);

    const isReport = kind === 'report';
    const workReminder = workReminderKinds.has(kind);
    const canResend = workReminder || kind === 'riskWarning' || Object.hasOwn(pcapIcons, kind);
    const forParents = isReport && audience === 'parents';
    const audiencePayload = isReport ? { audience } : {};
    const groupMail = preview?.recipientUnit === 'nhóm';
    const personLabel = forParents ? 'phụ huynh' : preview?.recipientUnit || 'học viên';

    useEffect(() => {
        let active = true;
        invoke({ action: 'preview', kind, resourceId, ...(initialStudentIds ? { studentIds: initialStudentIds } : {}),
            ...(kind === 'report' ? { audience } : {}), ...(paperKey ? { paperKey } : {}) }, 30000).then(result => {
            if (!active) return;
            setPreview(result);
            if (!summary && audience === 'students' && (initialStudentIds || initialStudentId)) {
                const initialIds = new Set(initialStudentIds || [initialStudentId]);
                setSelected(result.recipients.filter(student => initialIds.has(student.id) && !student.reason).map(student => student.id));
            }
        }).catch(err => { if (active) setError(err.message || 'Không tải được danh sách người nhận.'); });
        return () => { active = false; };
    }, [kind, resourceId, initialStudentId, initialStudentIds, summary, audience, paperKey]);

    const isAttendance = kind === 'attendance';
    const roster = (preview?.recipients || []).filter(person => !forParents || !initialStudentId || person.learnerId === initialStudentId);
    const changeAudience = value => {
        setAudience(value);
        setSelected([]);
        setSearch('');
        setPreviewChoice(null);
        setStudentPreview(null);
        setPreview(null);
        setError('');
    };
    const eligible = roster.filter(student => !student.reason);
    const eligibleIds = eligible.map(student => student.id);
    const previewCandidates = roster.filter(student => student.canPreview ?? !student.reason);
    const previewStudent = previewCandidates.find(student => student.id === previewChoice)
        || previewCandidates.find(student => selected.includes(student.id))
        || previewCandidates.find(student => !student.reason)
        || previewCandidates[0];
    const previewStudentId = previewStudent?.id;

    useEffect(() => {
        if (!previewStudentId) return;
        let active = true;
        setStudentPreview(null);
        invoke({ action: 'preview', kind, resourceId, previewStudentId, ...(initialStudentIds ? { studentIds: initialStudentIds } : {}),
            ...(kind === 'report' ? { audience } : {}), ...(paperKey ? { paperKey } : {}) }, 30000).then(result => {
            if (active) setStudentPreview({ id: previewStudentId, html: result.html, subject: result.subject });
        }).catch(err => {
            if (active) setStudentPreview({ id: previewStudentId, error: err.message || 'Chưa tải được mẫu email.' });
        });
        return () => { active = false; };
    }, [kind, resourceId, previewStudentId, preview, audience, paperKey, initialStudentIds]);

    const personalPreview = studentPreview?.id === previewStudentId ? studentPreview : null;
    const previewHtml = previewStudentId ? personalPreview?.html : preview?.html;
    const visibleRecipients = roster.filter(student =>
        `${student.name} ${student.learnerName || ''} ${student.recipientsLine || ''}`.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));
    const visibleEligible = visibleRecipients.filter(student => !student.reason);
    const sent = visibleRecipients.filter(student => student.reason && student.lastSentAt);
    const unavailable = visibleRecipients.filter(student => student.reason && !student.lastSentAt);
    const selectionLocked = sending || Boolean(requestId.current);
    const allSelected = eligibleIds.length > 0 && selected.length === eligibleIds.length;
    const toggleStudent = (id, checked) => {
        setSelected(ids => checked ? [...ids, id] : ids.filter(item => item !== id));
        if (checked) setPreviewChoice(id);
    };
    const failureDetails = (summary?.failureCodes || []).map(code => failureMessages[code]).filter(Boolean);
    const send = async () => {
        if (pending.current || !selected.length) return;
        pending.current = true;
        setSending(true);
        setError('');
        requestId.current ||= window.crypto.randomUUID();
        const reminderNumbers = workReminder && Object.fromEntries(eligible
            .filter(student => selected.includes(student.id) && student.nextReminderNumber != null)
            .map(student => [student.id, student.nextReminderNumber]));
        try {
            setSummary(await invoke({
                action: 'send', kind, resourceId, studentIds: selected,
                requestId: requestId.current, ...audiencePayload, ...(paperKey ? { paperKey } : {}),
                ...(reminderNumbers && Object.keys(reminderNumbers).length === selected.length ? { reminderNumbers } : {}),
            }, 540000));
            setSelected([]);
        } catch (err) {
            setError(err.message || 'Chưa xác nhận được kết quả gửi.');
        } finally {
            pending.current = false;
            setSending(false);
        }
    };

    const renderRecipients = (students, selectable) => <ul className="education-mail-list">
        {students.map(student => {
            const canPreview = student.canPreview ?? !student.reason;
            const active = previewStudentId === student.id;
            const resend = canResend && !student.reason && Boolean(student.lastSentAt);
            const status = student.reason ? (student.lastSentAt ? 'Đã gửi' : 'Chưa đủ điều kiện')
                : workReminder && student.nextReminderNumber > 1 ? `Nhắc lần ${student.nextReminderNumber}`
                    : resend ? 'Có thể gửi lại' : student.changed ? 'Có thể nhắc lại' : 'Có thể gửi';
            const reason = student.reason || student.change || eligibleReasons[kind];
            const photoURL = allUsers?.find(user => user.key === student.id)?.photoURL;
            return <li key={student.id} className={`education-mail-row${active ? ' is-previewing' : ''}`}>
                {selectable && !summary && <Checkbox aria-label={student.name}
                    checked={selected.includes(student.id)} disabled={selectionLocked}
                    onChange={event => toggleStudent(student.id, event.target.checked)} />}
                <div className="education-mail-person">
                    <PersonLabel name={student.name} photoURL={photoURL}>
                    {canPreview ? <button type="button" className="education-mail-person-link"
                        aria-label={`Xem email của ${student.name}`} aria-pressed={active}
                        onClick={() => setPreviewChoice(student.id)}>{student.name}</button>
                        : <strong>{student.name}</strong>}
                    </PersonLabel>
                    {student.learnerName && <small>Phụ huynh của {student.learnerName}</small>}
                    {student.recipientsLine && <small>{student.recipientsLine}</small>}
                    <small>{reason}{student.lastSentAt && ` · Gửi gần nhất ${sentDate.format(student.lastSentAt)}`}</small>
                    {resend && !workReminder && !student.changed && <small>Đã gửi email cho trường hợp này. Cân nhắc trước khi gửi lại.</small>}
                </div>
                <div className="education-mail-row-status">
                    <span className={`education-mail-status${!student.reason ? (resend || student.changed) ? ' is-reminder' : ' is-ready' : ''}`}>
                        {status}
                    </span>
                    {isAttendance && student.absenceCount != null && <small className="education-mail-absence">
                        {student.absenceCount > 2 && <EducationMailIcon kind="attendance" />}
                        {student.absenceCount} buổi vắng
                    </small>}
                </div>
            </li>;
        })}
    </ul>;

    return <Modal
        open centered width={1100} className="education-mail-dialog"
        title={<span className="education-mail-heading">
            <span className="education-mail-heading-icon"><EducationMailIcon kind={kind} /></span>
            <span>
                <strong>{preview?.subject?.replace(/^\[[^\]]+\]\s*/, '') || (isAttendance ? 'Cảnh báo chuyên cần' : 'Gửi email cho học viên')}</strong>
                {preview && <small>{preview.title} · {preview.className}</small>}
            </span>
        </span>}
        getContainer={() => document.fullscreenElement || document.body}
        onCancel={() => { if (!pending.current) onClose(); }}
        closable={!sending} maskClosable={!sending} keyboard={!sending}
        footer={<div className="education-mail-footer">
            {!summary && <span role="status">Đã chọn {selected.length} {personLabel}{groupMail && ' · Gửi riêng từng thành viên'}</span>}
            <div className="education-mail-actions">
                {summary ? <>
                    {canResend && <Button onClick={() => {
                        requestId.current = null;
                        setPreview(null);
                        setSummary(null);
                    }}>Chọn người nhận lại</Button>}
                    <Button type="primary" onClick={onClose}>Đóng</Button>
                </> : <>
                    <Button disabled={sending} onClick={onClose}>Hủy</Button>
                    <Button type="primary" icon={<EducationMailIcon kind={kind} />} loading={sending}
                        disabled={!selected.length} onClick={send}>
                        {selected.length ? `Gửi ${groupMail ? 'cho ' : ''}${selected.length} ${groupMail ? 'nhóm' : 'email'}` : 'Gửi email'}
                    </Button>
                </>}
            </div>
        </div>}>
        {isReport && !summary && <div className="education-mail-audience">
            <Radio.Group aria-label="Gửi báo cáo cho" value={audience} disabled={selectionLocked}
                onChange={event => changeAudience(event.target.value)}>
                <Radio.Button value="students">Học viên</Radio.Button>
                <Radio.Button value="parents">Phụ huynh</Radio.Button>
            </Radio.Group>
            <span>Ai có link báo cáo đều có thể mở mà không cần đăng nhập.</span>
        </div>}
        {error && <Alert className="education-mail-banner" showIcon type="error" message={error} />}
        {summary && <Alert className="education-mail-banner" showIcon type={summary.failed.length || summary.partial?.length ? 'warning' : 'success'}
            message={`Đã gửi ${groupMail ? 'đủ cho ' : ''}${summary.sent} ${groupMail ? 'nhóm' : 'email'} · Bỏ qua ${summary.skipped} · Lỗi ${summary.failed.length}${summary.partial?.length ? ` · Gửi thiếu người nhận ${summary.partial.length}` : ''}`}
            description={summary.failed.length > 0 || summary.warningsCreated > 0 || summary.warningsUpdated > 0 || summary.partial?.length > 0 || summary.remindersChanged > 0 ? <>
                {summary.warningsCreated > 0 && <div>Đã tạo {summary.warningsCreated} cảnh báo trong Chăm sóc học viên.</div>}
                {summary.warningsUpdated > 0 && <div>Đã ghi lượt gửi lại vào {summary.warningsUpdated} cảnh báo hiện có.</div>}
                {summary.remindersChanged > 0 && <div>{kind === 'reportSignatureReminder'
                    ? `Trạng thái báo cáo hoặc lượt nhắc của ${summary.remindersChanged} học viên đã thay đổi trong lúc gửi.`
                    : `Lịch sử gửi của ${summary.remindersChanged} người nhận đã thay đổi. Hãy kiểm tra lại lần nhắc trước khi gửi.`}</div>}
                {failureDetails.map(detail => <div key={detail}>{detail}</div>)}
                {summary.failed.length > 0 && <div>Chưa gửi được tới {summary.failed.join(', ')}.</div>}
                {summary.partial?.length > 0 && <div>Máy chủ từ chối một số địa chỉ của {summary.partial.join(', ')}. Lượt gửi đã được ghi nhận để tránh gửi trùng.</div>}
            </> : undefined} />}
        {!preview && !error && <div className="education-mail-loading"><Spin /></div>}
        {preview && <div className="education-mail-workspace">
            <section className="education-mail-pane education-mail-recipients" aria-label="Người nhận">
                <div className="education-mail-section-heading">
                    <h2>Người nhận</h2>
                    <span>{eligibleIds.length} có thể gửi</span>
                </div>
                {roster.length > 0 && <Input allowClear aria-label={`Tìm ${personLabel}`}
                    placeholder={forParents ? 'Tìm theo tên phụ huynh hoặc học viên' : personLabel === 'nhóm' ? 'Tìm theo tên nhóm hoặc thành viên' : 'Tìm theo tên học viên'} prefix={<SearchOutlined />} value={search}
                    onChange={event => setSearch(event.target.value)} />}
                {isAttendance && <p className="education-mail-note">
                    <EducationMailIcon kind="attendance" /> Cảnh báo từ 3 buổi vắng trong học phần này.
                </p>}
                {!summary && eligibleIds.length > 0 && <Checkbox className="education-mail-select-all"
                    checked={allSelected} indeterminate={selected.length > 0 && !allSelected}
                    disabled={selectionLocked}
                    onChange={event => setSelected(event.target.checked ? eligibleIds : [])}>
                    Chọn tất cả đủ điều kiện
                </Checkbox>}
                {visibleEligible.length > 0 && renderRecipients(visibleEligible, true)}
                {eligible.length === 0 && <p className="education-mail-empty">
                    {roster.length ? `Hiện chưa có ${personLabel} đủ điều kiện gửi email.`
                        : forParents ? 'Chưa có phụ huynh liên kết với học viên.' : 'Lớp này chưa có học viên đang học.'}
                </p>}
                {sent.length > 0 && <details className="education-mail-group">
                    <summary>Đã gửi <span>{sent.length} {personLabel}</span></summary>
                    {renderRecipients(sent, false)}
                </details>}
                {unavailable.length > 0 && <details className="education-mail-group">
                    <summary>Chưa đủ điều kiện <span>{unavailable.length} {personLabel}</span></summary>
                    {renderRecipients(unavailable, false)}
                </details>}
                {roster.length > 0 && visibleRecipients.length === 0 && <p className="education-mail-empty">
                    Không tìm thấy người nhận phù hợp.
                </p>}
            </section>
            <section className="education-mail-pane education-mail-preview" aria-label="Xem trước email">
                <div className="education-mail-section-heading"><h2>Xem trước email</h2></div>
                <div className="education-mail-preview-person">
                    <span>{previewStudent ? <>Đang xem cho <strong>{previewStudent.name}</strong></> : 'Mẫu chung'}</span>
                    {previewCandidates.length > 1 && <Select aria-label={forParents ? 'Phụ huynh xem mẫu' : 'Học viên xem mẫu'} size="small"
                        value={previewStudentId} onChange={setPreviewChoice} getPopupContainer={node => node.parentElement}
                        options={previewCandidates.map(student => ({ value: student.id, label: student.name }))} />}
                </div>
                <div className="education-mail-message">
                    <div className="education-mail-message-subject"><span>Chủ đề</span><strong>{personalPreview?.subject || preview.subject}</strong></div>
                    {personalPreview?.error && <Alert showIcon type="error" message={personalPreview.error} />}
                    {previewStudentId && !personalPreview && <div className="education-mail-loading"><Spin /></div>}
                    {previewHtml && <iframe title="Mẫu email gửi học viên" sandbox="" srcDoc={previewHtml} />}
                </div>
            </section>
        </div>}
    </Modal>;
}

export function EducationMailButton({ kind, resourceId, studentId, children = 'Gửi email', ...props }) {
    const [open, setOpen] = useState(false);
    return <>
        <Button {...props} icon={<EducationMailIcon kind={kind} />} onClick={() => setOpen(true)}>{children}</Button>
        {open && <EducationMailDialog kind={kind} resourceId={resourceId} initialStudentId={studentId} onClose={() => setOpen(false)} />}
    </>;
}
