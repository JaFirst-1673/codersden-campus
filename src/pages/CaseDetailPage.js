import CaseJournalEntry from '../components/common/CaseJournalEntry';
import { CaseColumns, CaseField, CaseWorkspace } from '../components/common/CaseWorkspace';
import CaseToolbar from '../components/common/CaseToolbar';
import { caseNotificationContext } from '../utils/notificationDetails';
import { supportLogAuthorId } from '../utils/supportLogAuthor';
import { PersonLabel } from '../components/common/PersonAvatar';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { palette } from '../theme/designSystem';
/* ─────────────────────────────────────────────────────────────────────────────
   File: src/pages/CaseDetailPage.js
   Route: /interventions/:caseId
   Chi tiết 1 case — thông tin + "Chatter" kiểu Odoo (nhật ký/lognote realtime).
   Nếu case do HỌC SINH tự gửi (caseType === 'student_request'), nội dung gốc
   không cho sửa/xoá — giáo viên chỉ có thể đổi trạng thái, nhận xử lý, và
   thêm lognote. Mọi lognote mới đẩy realtime tới học sinh qua collection
   'notifications' (giống cơ chế nhắn tin).
────────────────────────────────────────────────────────────────────────────── */
import React, { useEffect, useRef, useState } from 'react';
import { Button, message, Modal, Popconfirm, Select, Spin } from 'antd';
import {
    ArrowLeftOutlined, SendOutlined, CheckCircleOutlined, CheckOutlined, UserSwitchOutlined,
} from '@ant-design/icons';
import { DeleteOutlined, EditOutlined } from '../theme/outlinedIcons';
import {
    doc, onSnapshot, updateDoc, deleteDoc, arrayUnion, addDoc, collection, runTransaction,
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { COLLECTIONS } from '../services/firebase/collections';
import { assignSupportCase, CASE_STAFF_ROLES } from '../services/firebase/caseAssignment';
import { getRoles, isCoordinatorOnly, ROLE_LABELS } from '../utils/roles';
import { useAuth } from '../context/UserContext';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import RichTextEditor from '../components/RichTextEditor';
import {
    CASE_CONFIGS, STATUS, isClosedStatus, normalizeStatus, genId, fmt, stripHtml,
} from '../config/caseConfig';
import { SC } from '../config/studentCareTheme';

const T = {
    border: palette.border, borderDk: '#d1d5db', text: palette.text,
    muted: '#6b7280', faint: '#9ca3af', accent: '#875bf7', accentBg: '#f5f3ff',
};

const FieldDisplay = ({ field, value }) => {
    if (!value) return <span style={{ color: T.faint, fontStyle: 'italic' }}>—</span>;
    if (field.type === 'date') return <span>{fmt(value, 'DD/MM/YYYY')}</span>;
    if (field.type === 'time') return <span>{fmt(value, 'HH:mm')}</span>;
    if (field.type === 'editor') return <div style={{ fontSize: 13.5, lineHeight: 1.7, color: T.text }} dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(value) }} />;
    if (field.type === 'link') return <a href={value} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13.5, color: T.accent, wordBreak: 'break-all', textDecoration: 'underline' }}>{value}</a>;
    return <span style={{ fontSize: 13.5, color: T.text }}>{value}</span>;
};

const baseInput = {
    width: '100%', padding: '6px 10px', height: 34, borderRadius: 6,
    border: `1px solid ${T.borderDk}`, fontSize: 13.5, background: '#fff',
    outline: 'none', boxSizing: 'border-box', color: T.text,
};

const FieldInput = ({ field, value, onChange }) => {
    const set = (v) => onChange(field.name, v);
    if (field.type === 'date') return <input type="date" style={baseInput} value={value ? fmt(value, 'YYYY-MM-DD') : ''} onChange={e => set(e.target.value ? new Date(e.target.value) : null)} />;
    if (field.type === 'time') return <input type="time" style={baseInput} value={value ? fmt(value, 'HH:mm') : ''} onChange={e => set(e.target.value)} />;
    if (field.type === 'select') return (
        <select style={{ ...baseInput, cursor: 'pointer' }} value={value || ''} onChange={e => set(e.target.value)}>
            <option value="">— Chọn —</option>
            {field.options?.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
    );
    if (field.type === 'editor') return <RichTextEditor value={value || ''} onChange={set} placeholder={field.placeholder || field.label} />;
    return <input type="text" style={baseInput} value={value || ''} onChange={e => set(e.target.value)} placeholder={field.placeholder || field.label} />;
};

export default function CaseDetailPage() {
    const { hasRole } = useAuth();
    const { caseId } = useParams();
    if (!hasRole(CASE_STAFF_ROLES)) return <Navigate to="/" replace />;
    return <CaseDetailPageContent key={caseId} caseId={caseId} />;
}

function CaseDetailPageContent({ caseId }) {
    const { allUsers, allClasses, userData, hasRole } = useAuth();
    const navigate = useNavigate();
    const logListRef = useRef(null);



    const currentUid  = userData?.auth?.uid || null;
    const currentName = userData?.firestore?.displayName || userData?.auth?.displayName || 'Giáo viên';

    const [caseItem, setCaseItem] = useState(null);
    const [loading, setLoading]   = useState(true);
    const [notFound, setNotFound] = useState(false);
    useEffect(() => {
        const unsub = onSnapshot(doc(db, COLLECTIONS.RISK_CASES, caseId), snap => {
            if (!snap.exists()) { setNotFound(true); setLoading(false); return; }
            setNotFound(false);
            setCaseItem({ key: snap.id, ...snap.data(), status: normalizeStatus(snap.data().status) });
            setLoading(false);
        }, err => { console.error(err); setLoading(false); });
        return () => unsub();
    }, [caseId]);

    const [editing, setEditing]   = useState(false);
    const [editForm, setEditForm] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [logHtml, setLogHtml]   = useState('');
    const [logSending, setLogSending] = useState(false);
    const [assignment, setAssignment] = useState(null);
    const [assigning, setAssigning] = useState(false);
    const [changingStatus, setChangingStatus] = useState(false);

    useEffect(() => {
        const logList = logListRef.current;
        if (logList) logList.scrollTop = logList.scrollHeight;
    }, [caseItem?.progressLogs?.length]);

    if (loading) return <div style={{ padding: 60, textAlign: 'center' }}><Spin size="large" /></div>;
    if (notFound || !caseItem) return (
        <div style={{ padding: 60, textAlign: 'center', color: T.faint }}>
            Không tìm thấy case này.
            <div style={{ marginTop: 12 }}>
                <button onClick={() => navigate('/interventions')} style={{ padding: '8px 18px', borderRadius: 8, border: 'none', background: T.accent, color: '#fff', cursor: 'pointer', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}><ArrowLeftOutlined /> Về danh sách</button>
            </div>
        </div>
    );

    const cfg  = CASE_CONFIGS[caseItem.caseType] || CASE_CONFIGS.other;
    const logs = caseItem.progressLogs || [];
    const isStudentSubmitted = caseItem.caseType === 'student_request';
    const student = allUsers?.find(u => u.key === caseItem.studentId);
    const studentName = student?.displayName?.trim() || student?.name?.trim() || caseItem.studentName || 'Chưa có tên học sinh';
    const personalEmail = typeof student?.personalEmail === 'string' ? student.personalEmail.trim() : '';
    const parentNames = caseItem.studentId ? (allUsers || [])
        .filter(user => user.studentId === caseItem.studentId && getRoles(user).includes('parent'))
        .map(user => user.displayName?.trim() || user.name?.trim())
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi')) : [];
    const owner = allUsers?.find(u => u.key === caseItem.responsibleId);
    const ownerName = owner?.displayName || caseItem.responsibleName || 'Chưa có người phụ trách';
    const savedClassId = caseItem.classId || caseItem.caseData?.classId;
    const caseClasses = (allClasses || []).filter(item => item.studentIds?.includes(caseItem.studentId)
        && (savedClassId ? item.key === savedClassId
            : !caseItem.className || caseItem.className === (item.className || item.name)));
    const classId = savedClassId || assignment?.classId || (caseClasses.length === 1 ? caseClasses[0].key : undefined);
    const staffOptions = (assignment ? allUsers || [] : [])
        .filter(user => user.key && user.key !== assignment?.ownerId)
        .flatMap(user => {
            const roles = getRoles(user).filter(role => CASE_STAFF_ROLES.includes(role));
            if (!roles.length || (isCoordinatorOnly(user) &&
                (!classId || user.status === 'inactive' || !user.coordinatorClassIds?.includes(classId) ||
                    (Array.isArray(user.coordinatorStudentIds) && !user.coordinatorStudentIds.includes(caseItem.studentId))))) return [];
            const name = user.displayName || user.name || user.email || 'Nhân sự';
            const roleNames = roles.map(role => ROLE_LABELS[role] || 'Nhân sự').join(', ');
            const account = user.email && user.email !== name ? ` · ${user.email}` : '';
            return [{ value: user.key, label: `${name} · ${roleNames}${account}` }];
        }).sort((a, b) => a.label.localeCompare(b.label, 'vi'));

    const handleStatusChange = async (newStatus) => {
        if (newStatus === caseItem.status || changingStatus) return;
        setChangingStatus(true);
        try {
            const ref = doc(db, COLLECTIONS.RISK_CASES, caseItem.key);
            await runTransaction(db, async transaction => {
                const snapshot = await transaction.get(ref);
                if (!snapshot.exists()) throw new Error('Không tìm thấy hồ sơ hỗ trợ.');
                const oldStatus = normalizeStatus(snapshot.data().status);
                if (oldStatus === newStatus) return;
                transaction.update(ref, {
                    status: newStatus, updatedAt: new Date(),
                    progressLogs: arrayUnion({
                        id: genId(), note: `Đã đổi trạng thái từ <b>${STATUS[oldStatus].label}</b> sang <b>${STATUS[newStatus].label}</b>.`,
                        kind: 'status_change', createdBy: currentName, createdAt: new Date(), isTeacher: true, isSystemLog: true,
                    }),
                });
            });
            message.success(`Đã đổi trạng thái sang ${STATUS[newStatus].label}`);
        } catch (err) { message.error(err.message); }
        finally { setChangingStatus(false); }
    };

    const assign = async (recipientId, expectedOwner) => {
        if (!recipientId || assigning) return;
        setAssigning(true);
        try {
            const name = await assignSupportCase({
                caseId: caseItem.key, expectedOwner, recipientId, actorId: currentUid, actorName: currentName, ...(classId ? { classId } : {}),
            });
            setAssignment(null);
            message.success(recipientId === currentUid ? 'Bạn đã nhận xử lý hồ sơ' : `Đã giao hồ sơ cho ${name}`);
        } catch (err) { message.error(err.message); }
        finally { setAssigning(false); }
    };

    const handleSaveEdit = async () => {
        setSubmitting(true);
        try {
            // So sánh dữ liệu cũ/mới để ghi rõ TRƯỜNG NÀO vừa bị sửa vào nhật ký —
            // không chỉ "đã sửa" chung chung, mà nêu đích danh field đã đổi.
            const changedLabels = cfg.fields
                .filter(f => stripHtml(String(caseItem.caseData?.[f.name] ?? '')) !== stripHtml(String(editForm[f.name] ?? '')))
                .map(f => f.label);
            const auditLog = {
                id: genId(),
                note: changedLabels.length
                    ? `<b>${currentName}</b> đã chỉnh sửa: <b>${changedLabels.join(', ')}</b>`
                    : `<b>${currentName}</b> đã lưu chỉnh sửa thông tin case`,
                kind: 'edited',
                createdBy: currentName, createdAt: new Date(), isTeacher: true, isSystemLog: true,
            };
            await updateDoc(doc(db, COLLECTIONS.RISK_CASES, caseItem.key), {
                caseData: editForm, updatedAt: new Date(), progressLogs: arrayUnion(auditLog),
            });
            message.success('Đã lưu'); setEditing(false);
        } catch (err) { message.error(err.message); }
        finally { setSubmitting(false); }
    };

    const handleDelete = async () => {
        try {
            await deleteDoc(doc(db, COLLECTIONS.RISK_CASES, caseItem.key));
            message.success('Đã xóa case');
            navigate('/interventions');
        } catch (err) { message.error(err.message); }
    };

    const handleSendLog = async () => {
        if (!stripHtml(logHtml)) return;
        setLogSending(true);
        try {
            const newLog = { id: genId(), authorId: currentUid, note: logHtml, createdBy: currentName, createdAt: new Date(), isTeacher: true };
            const ref = doc(db, COLLECTIONS.RISK_CASES, caseItem.key);
            await runTransaction(db, async transaction => {
                const snapshot = await transaction.get(ref);
                if (!snapshot.exists()) throw new Error('Không tìm thấy hồ sơ hỗ trợ.');
                transaction.update(ref, {
                    progressLogs: arrayUnion(newLog), updatedAt: new Date(),
                    ...(snapshot.data().responsibleId ? {} : { responsibleId: currentUid, responsibleName: currentName }),
                });
            });
            setLogHtml('');
            await addDoc(collection(db, COLLECTIONS.NOTIFICATIONS), {
                receiverId: caseItem.studentId, receiverName: caseItem.studentName,
                title: `Cập nhật case ${caseItem.caseId}`,
                message: `${currentName} đã thêm ghi chú mới`,
                type: 'student_request', caseDocId: caseItem.key, link: '/student-care', isRead: false, createdAt: new Date(),
                context: caseNotificationContext(caseItem),
            });
        } catch (err) { message.error(err.message); }
        finally { setLogSending(false); }
    };

    return (
        <CaseWorkspace toolbar={
                <CaseToolbar config={cfg} code={caseItem.caseId} onBack={() => navigate('/interventions')}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        <label htmlFor="case-status" style={{ fontSize: 12, fontWeight: 700, color: SC.muted }}>Trạng thái</label>
                        <Select id="case-status" size="small" aria-label="Đổi trạng thái hồ sơ" value={caseItem.status}
                            loading={changingStatus} disabled={changingStatus} onChange={handleStatusChange}
                            style={{ width: 148 }}
                            options={Object.entries(STATUS).map(([value, status]) => ({
                                value, label: <span style={{ color: status.color, fontWeight: 700 }}>{status.label}</span>,
                            }))} />

                        {!isStudentSubmitted && !cfg.automatic && !editing && (
                            <>
                                <button onClick={() => { setEditing(true); setEditForm({ ...caseItem.caseData }); }} style={{ padding: '6px 14px', borderRadius: 9, border: `1px solid ${SC.borderDk}`, background: '#fff', color: SC.muted, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                                    <EditOutlined /> Sửa
                                </button>
                                <Popconfirm title="Xóa case này?" okType="danger" onConfirm={handleDelete}>
                                    <button style={{ padding: '6px 14px', borderRadius: 9, border: '1px solid #fca5a5', background: '#fef2f2', color: '#b91c1c', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5 }}>
                                        <DeleteOutlined /> Xóa
                                    </button>
                                </Popconfirm>
                            </>
                        )}
                        {!isStudentSubmitted && editing && (
                            <>
                                <button onClick={handleSaveEdit} disabled={submitting} className="sc-btn-glow" style={{ padding: '6px 16px', borderRadius: 9, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                                    {submitting ? 'Đang lưu...' : <><CheckOutlined /> Lưu</>}
                                </button>
                                <button onClick={() => setEditing(false)} style={{ padding: '6px 16px', borderRadius: 9, border: `1px solid ${SC.borderDk}`, background: '#fff', color: SC.muted, fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>Hủy</button>
                            </>
                        )}
                    </div>
                </CaseToolbar>}>

                {assignment && <Modal open centered title={assignment.ownerId ? 'Chuyển giao hồ sơ' : 'Giao xử lý hồ sơ'}
                    onCancel={() => setAssignment(null)} onOk={() => assign(assignment.recipientId, assignment.ownerId)}
                    okText={assignment.ownerId ? 'Xác nhận chuyển giao' : 'Xác nhận giao xử lý'} cancelText="Hủy"
                    confirmLoading={assigning} okButtonProps={{ disabled: !assignment.recipientId }}
                    cancelButtonProps={{ disabled: assigning }} closable={!assigning} maskClosable={!assigning} keyboard={!assigning}>
                    <p>{studentName} · {caseItem.caseId || cfg.label}</p>
                    <p>Người phụ trách hiện tại <strong>{assignment.ownerName}</strong></p>
                    {!savedClassId && caseClasses.length > 1 && <>
                        <label htmlFor="case-assignment-class">Lớp của hồ sơ</label>
                        <Select id="case-assignment-class" aria-label="Lớp của hồ sơ" showSearch optionFilterProp="label"
                            style={{ width: '100%', margin: '6px 0 12px' }} value={classId}
                            placeholder="Chọn lớp để giao cho Teacher Assistant"
                            options={caseClasses.map(item => ({ value: item.key, label: item.className || item.name || item.key }))}
                            onChange={value => setAssignment(current => ({ ...current, classId: value, recipientId: undefined }))} />
                    </>}
                    <label htmlFor="case-recipient">Người nhận xử lý</label>
                    <Select id="case-recipient" aria-label="Người nhận xử lý" showSearch
                        optionFilterProp="label" style={{ width: '100%', marginTop: 6 }}
                        notFoundContent="Không tìm thấy nhân sự phù hợp" placeholder="Tìm theo tên, vai trò hoặc email"
                        disabled={assigning} value={assignment.recipientId}
                        onChange={recipientId => setAssignment(current => ({ ...current, recipientId }))} options={staffOptions} />
                    <p style={{ margin: '12px 0 0', color: SC.muted }}>Thao tác được ghi vào nhật ký hỗ trợ.</p>
                </Modal>}

                <CaseColumns journalRef={logListRef} count={logs.length} information={<>
                            <dl className="cd-case-fields">
                                <CaseField label="Học sinh"><PersonLabel name={studentName} photoURL={student?.photoURL}><strong>{studentName}</strong></PersonLabel></CaseField>
                                {hasRole('admin') && <CaseField label="Email cá nhân">{personalEmail || 'Chưa có email cá nhân'}</CaseField>}
                                {parentNames.length > 0 && <CaseField label="Phụ huynh">{parentNames.join(', ')}</CaseField>}
                                <CaseField label="Người phụ trách">
                                    <div className="cd-case-owner">
                                        {owner ? <PersonLabel name={ownerName} photoURL={owner.photoURL}>
                                            <strong>{ownerName}{caseItem.responsibleId === currentUid && ' (bạn)'}</strong>
                                        </PersonLabel> : <strong>{ownerName}</strong>}
                                        {!isClosedStatus(caseItem.status) && currentUid && <div className="cd-case-owner-actions">
                                            {!caseItem.responsibleId && <Button size="small" icon={<CheckCircleOutlined />} loading={assigning && !assignment}
                                                onClick={() => assign(currentUid, null)}>Nhận xử lý</Button>}
                                            <Button size="small" icon={<UserSwitchOutlined />} disabled={assigning}
                                                onClick={() => setAssignment({ ownerId: caseItem.responsibleId || null, ownerName, recipientId: undefined })}>
                                                {caseItem.responsibleId ? 'Chuyển giao' : 'Giao xử lý'}
                                            </Button>
                                        </div>}
                                    </div>
                                </CaseField>
                                <CaseField label="Người tạo">{caseItem.createdByName || '—'}</CaseField>
                                <CaseField label="Ngày tạo">{fmt(caseItem.createdAt, 'DD/MM/YYYY HH:mm')}</CaseField>
                                {isStudentSubmitted && <>
                                    {caseItem.className && <CaseField label="Lớp học">{caseItem.className}</CaseField>}
                                    {caseItem.hocPhan && <CaseField label="Học phần">{caseItem.hocPhan}</CaseField>}
                                    {caseItem.lastBuoi && <CaseField label="Buổi gần nhất">{caseItem.lastBuoi}</CaseField>}
                                </>}
                            </dl>
                            <dl className="cd-case-fields">
                                {editing && !cfg.automatic ? cfg.fields.map(f => (
                                    <CaseField key={f.name} label={<>{f.label}{f.required && <span aria-hidden="true"> *</span>}</>} wide={f.type === 'editor'}>
                                        <FieldInput field={f} value={editForm[f.name]} onChange={(n, v) => setEditForm(s => ({ ...s, [n]: v }))} />
                                    </CaseField>
                                )) : cfg.fields.filter(f => !f.optional || caseItem.caseData?.[f.name]).map(f => (
                                    <CaseField key={f.name} label={f.label} wide={f.type === 'editor' || f.name === 'description'}>
                                        <FieldDisplay field={f} value={caseItem.caseData?.[f.name]} />
                                    </CaseField>
                                ))}
                            </dl>
                </>} journal={
                            logs.length === 0
                                ? <div style={{ textAlign: 'center', color: SC.faint, fontSize: 13, paddingTop: 40 }}>Chưa có ghi chú. Nhập bên dưới.</div>
                                : logs.map(l => <CaseJournalEntry key={l.id} log={l}
                                    photoURL={allUsers?.find(user => user.key === supportLogAuthorId(l, caseItem))?.photoURL} />)
                } composer={<>
                            <div className="cd-support-composer" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'flex-end', gap: 8 }}>
                                <div className="cd-support-composer-input">
                                    <RichTextEditor compact value={logHtml} onChange={setLogHtml} placeholder="Thêm ghi chú tiến trình..." />
                                </div>
                                <button type="button" onClick={handleSendLog} disabled={logSending || !stripHtml(logHtml)} className="sc-btn-glow"
                                    style={{ padding: '8px 12px', minHeight: 40, borderRadius: 10, fontSize: 13, fontWeight: 700, cursor: logSending ? 'not-allowed' : 'pointer', opacity: (logSending || !stripHtml(logHtml)) ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                                    <SendOutlined /> {logSending ? 'Đang gửi...' : 'Gửi ghi chú'}
                                </button>
                            </div>
                            <div style={{ marginTop: 5, fontSize: 11, color: SC.faint, fontWeight: 600 }}>Học sinh nhận thông báo ngay khi gửi</div>
                </>} />
        </CaseWorkspace>
    );
}
