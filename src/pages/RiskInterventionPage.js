import { caseNotificationContext } from '../utils/notificationDetails';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { supportLogAuthorId } from '../utils/supportLogAuthor';
import { palette } from '../theme/designSystem';
/* ─────────────────────────────────────────────────────────────────────────────
   File: src/pages/RiskInterventionPage.js  (v3 — URL-based routing)
   Route:  /interventions/:studentId/:caseId?
   Layout: Odoo CRM — 3 cột cố định, không Modal
   RichTextEditor cho mọi ô editor + chat log
────────────────────────────────────────────────────────────────────────────── */
import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { message, Popconfirm, Spin, Tooltip } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import { ArrowLeftOutlined, CloseOutlined, PlusOutlined, SendOutlined } from '@ant-design/icons';
import { DeleteOutlined, EditOutlined, MessageOutlined, WarningOutlined } from '../theme/outlinedIcons';
import {
    collection, addDoc, updateDoc, doc, deleteDoc,
    query, where, orderBy, onSnapshot, arrayUnion,
} from 'firebase/firestore';
import { COLLECTIONS } from '../services/firebase/collections';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { getRoles } from '../utils/roles';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import RichTextEditor from '../components/RichTextEditor';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
dayjs.extend(relativeTime);

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────
export const CASE_CONFIGS = {
    parent_call: {
        label: 'Gọi điện PH', icon: "", color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe',
        fields: [
            { name: 'callDate',    label: 'Ngày gọi',      type: 'date',   required: true },
            { name: 'callTime',    label: 'Giờ gọi',        type: 'time',   required: true },
            { name: 'caller',      label: 'Người gọi',      type: 'text',   required: true },
            { name: 'participant', label: 'Người tham dự',  type: 'text',   required: true, placeholder: 'VD: Mẹ, Bố...' },
            { name: 'topic',       label: 'Chủ đề',         type: 'text',   required: true },
            { name: 'summary',     label: 'Nội dung',       type: 'editor', required: true },
            { name: 'agreements',  label: 'Thỏa thuận',     type: 'editor' },
            { name: 'followUp',    label: 'Hẹn tiếp theo',  type: 'date' },
        ],
    },
    meeting: {
        label: 'Họp phụ huynh trực tuyến', icon: "", color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe',
        fields: [
            { name: 'meetingDate', label: 'Ngày họp',       type: 'date',   required: true },
            { name: 'meetingTime', label: 'Giờ họp',        type: 'time',   required: true },
            { name: 'location',    label: 'Địa điểm',       type: 'text',   required: true },
            { name: 'meetLink',    label: 'Link Meet',       type: 'link',   placeholder: 'https://meet.google.com/...' },
            { name: 'topic',       label: 'Chủ đề',         type: 'text',   required: true },
            { name: 'summary',     label: 'Biên bản',       type: 'editor', required: true },
            { name: 'decisions',   label: 'Quyết định',     type: 'editor' },
            { name: 'nextMeeting', label: 'Họp tiếp theo',  type: 'date' },
        ],
    },
    tutoring: {
        label: 'Phụ đạo', icon: "", color: '#047857', bg: '#ecfdf5', border: '#a7f3d0',
        fields: [
            { name: 'tutorDate',   label: 'Ngày phụ đạo',   type: 'date',   required: true },
            { name: 'tutorTime',   label: 'Giờ bắt đầu',    type: 'time',   required: true },
            { name: 'duration',    label: 'Thời lượng',      type: 'text',   required: true, placeholder: 'VD: 90 phút' },
            { name: 'location',    label: 'Địa điểm / Link', type: 'text',   required: true },
            { name: 'tutor',       label: 'Người phụ đạo',   type: 'text',   required: true },
            { name: 'topics',      label: 'Chủ đề ôn tập',   type: 'editor', required: true },
            { name: 'attendance',  label: 'Điểm danh',       type: 'text',   placeholder: 'Có mặt / Vắng...' },
            { name: 'result',      label: 'Kết quả buổi',    type: 'editor' },
        ],
    },
    warning: {
        label: 'Cảnh báo', icon: "", color: '#b91c1c', bg: '#fef2f2', border: '#fecaca',
        fields: [
            { name: 'warningDate', label: 'Ngày cảnh báo',  type: 'date',   required: true },
            { name: 'warningType', label: 'Loại cảnh báo',  type: 'select', required: true,
              options: ['Nhắc nhở', 'Cảnh báo lần 1', 'Cảnh báo lần 2', 'Cảnh báo cuối'] },
            { name: 'violation',   label: 'Vi phạm',        type: 'editor', required: true },
            { name: 'consequence', label: 'Hậu quả',        type: 'editor', required: true },
            { name: 'promise',     label: 'Lời hứa HS',     type: 'editor' },
            { name: 'witness',     label: 'Người chứng',    type: 'text' },
        ],
    },
    email: {
        label: 'Email / Thư', icon: "", color: '#0e7490', bg: '#ecfeff', border: '#a5f3fc',
        fields: [
            { name: 'sentDate',    label: 'Ngày gửi',       type: 'date',   required: true },
            { name: 'recipient',   label: 'Người nhận',     type: 'text',   required: true },
            { name: 'subject',     label: 'Tiêu đề',        type: 'text',   required: true },
            { name: 'summary',     label: 'Nội dung',       type: 'editor', required: true },
            { name: 'response',    label: 'Phản hồi',       type: 'editor' },
        ],
    },
    other: {
        label: 'Khác', icon: "", color: '#475569', bg: '#f8fafc', border: '#cbd5e1',
        fields: [
            { name: 'actionDate',  label: 'Ngày thực hiện', type: 'date',   required: true },
            { name: 'actionType',  label: 'Loại hành động', type: 'text',   required: true },
            { name: 'description', label: 'Mô tả chi tiết', type: 'editor', required: true },
            { name: 'result',      label: 'Kết quả',        type: 'editor' },
        ],
    },
};

export const STATUS = {
    open:        { label: 'New Request',          dot: '#ef4444', bg: '#fef2f2', color: '#b91c1c' },
    in_progress: { label: 'In Progress', dot: '#f59e0b', bg: '#fffbeb', color: '#92400e' },
    closed:      { label: 'Done',     dot: '#10b981', bg: '#f0fdf4', color: '#065f46' },
};

const STALE_DAYS = 7;

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const genId = () => {
    const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    return 'CASE-' + Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
};

const toDayjs = (v) => {
    if (!v) return null;
    if (dayjs.isDayjs(v)) return v;
    if (v?.toDate) return dayjs(v.toDate());
    return dayjs(v);
};

const fmt = (v, f = 'DD/MM/YYYY HH:mm') => {
    const d = toDayjs(v);
    return d?.isValid() ? d.format(f) : '—';
};

const fromNow = (v) => {
    const d = toDayjs(v);
    return d?.isValid() ? d.fromNow() : '';
};

const isStale = (c) =>
    c.status !== 'closed' && dayjs().diff(toDayjs(c.updatedAt), 'day') > STALE_DAYS;

const stripHtml = (html) => (html || '').replace(/<[^>]*>/g, '').trim();

// ─────────────────────────────────────────────────────────────────────────────
// Design tokens — Odoo-inspired
// ─────────────────────────────────────────────────────────────────────────────
const T = {
    col1:      220,
    col2:      300,
    sidebar:   '#f3f4f6',
    canvas:    '#ffffff',
    border:    palette.border,
    borderDk:  '#d1d5db',
    text:      palette.text,
    muted:     '#6b7280',
    faint:     '#9ca3af',
    accent:    '#875bf7',
    accentBg:  '#f5f3ff',
};

// ─────────────────────────────────────────────────────────────────────────────
// Reusable UI atoms
// ─────────────────────────────────────────────────────────────────────────────
const StatusPill = ({ status: s }) => (
    <span style={{
        display: 'inline-flex', alignItems: 'center', gap: 5,
        padding: '2px 10px', borderRadius: 16, fontSize: 11.5, fontWeight: 700,
        background: STATUS[s]?.bg, color: STATUS[s]?.color,
    }}>
        <span style={{ width: 6, height: 6, borderRadius: '50%', background: STATUS[s]?.dot }} />
        {STATUS[s]?.label}
    </span>
);

const SectionLabel = ({ children }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <span style={{ fontSize: 11, fontWeight: 700, color: T.faint, textTransform: 'uppercase', letterSpacing: 0.8 }}>{children}</span>
        <div style={{ flex: 1, height: 1, background: T.border }} />
    </div>
);

const FieldLabel = ({ children, required }) => (
    <div style={{ fontSize: 11, fontWeight: 700, color: T.faint, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 5 }}>
        {children}{required && <span style={{ color: '#ef4444', marginLeft: 3 }}>*</span>}
    </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// Field: display
// ─────────────────────────────────────────────────────────────────────────────
const FieldDisplay = ({ field, value }) => {
    if (!value) return <span style={{ color: T.faint, fontStyle: 'italic' }}>—</span>;
    if (field.type === 'date') return <span>{fmt(value, 'DD/MM/YYYY')}</span>;
    if (field.type === 'time') return <span>{fmt(value, 'HH:mm')}</span>;
    if (field.type === 'editor') return (
        <div style={{ fontSize: 13.5, lineHeight: 1.7, color: T.text }}
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(value) }} />
    );
    if (field.type === 'link') return (
        <a href={value} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 13.5, color: T.accent, wordBreak: 'break-all', textDecoration: 'underline' }}>
            {value}
        </a>
    );
    return <span style={{ fontSize: 13.5, color: T.text }}>{value}</span>;
};

// ─────────────────────────────────────────────────────────────────────────────
// Field: input
// ─────────────────────────────────────────────────────────────────────────────
const baseInput = {
    width: '100%', padding: '6px 10px', height: 34,
    borderRadius: 6, border: `1px solid ${T.borderDk}`,
    fontSize: 13.5, background: '#fff', outline: 'none',
    boxSizing: 'border-box', color: T.text,
};

const FieldInput = ({ field, value, onChange }) => {
    const set = (v) => onChange(field.name, v);
    if (field.type === 'date') return (
        <input type="date" style={baseInput}
            value={value ? fmt(value, 'YYYY-MM-DD') : ''}
            onChange={e => set(e.target.value ? new Date(e.target.value) : null)} />
    );
    if (field.type === 'time') return (
        <input type="time" style={baseInput}
            value={value ? fmt(value, 'HH:mm') : ''}
            onChange={e => set(e.target.value)} />
    );
    if (field.type === 'select') return (
        <select style={{ ...baseInput, cursor: 'pointer' }}
            value={value || ''} onChange={e => set(e.target.value)}>
            <option value="">— Chọn —</option>
            {field.options?.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
    );
    if (field.type === 'editor') return (
        <RichTextEditor value={value || ''} onChange={set}
            placeholder={field.placeholder || field.label} />
    );
    return (
        <input type="text" style={baseInput}
            value={value || ''}
            onChange={e => set(e.target.value)}
            placeholder={field.placeholder || field.label} />
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// Chat bubble (Odoo Chatter style)
// ─────────────────────────────────────────────────────────────────────────────
const ChatBubble = ({ log, photoURL }) => {
    const isStudent = !!log.isStudentResponse;
    return (
        <div style={{
            display: 'flex', gap: 10, marginBottom: 16,
            flexDirection: isStudent ? 'row-reverse' : 'row',
            alignItems: 'flex-start',
        }}>
            <Avatar size={30} src={photoURL} style={{
                background: isStudent ? '#d1fae5' : '#ede9fe',
                color: isStudent ? '#065f46' : '#5b21b6',
                fontSize: 12, fontWeight: 700, flexShrink: 0,
            }}>
                {(log.createdBy || '?')[0]}
            </Avatar>
            <div style={{ maxWidth: '70%' }}>
                <div style={{
                    display: 'flex', gap: 6, alignItems: 'baseline',
                    marginBottom: 4,
                    justifyContent: isStudent ? 'flex-end' : 'flex-start',
                }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: isStudent ? '#059669' : '#5b21b6' }}>
                        {log.createdBy}
                    </span>
                    <Tooltip title={fmt(log.createdAt)}>
                        <span style={{ fontSize: 11, color: T.faint, cursor: 'default' }}>
                            {fromNow(log.createdAt)}
                        </span>
                    </Tooltip>
                    {isStudent && (
                        <span style={{ fontSize: 10, background: '#dcfce7', color: '#059669', borderRadius: 10, padding: '1px 6px', fontWeight: 700 }}>
                            Học sinh
                        </span>
                    )}
                </div>
                <div style={{
                    padding: '10px 14px',
                    borderRadius: isStudent ? '14px 4px 14px 14px' : '4px 14px 14px 14px',
                    background: isStudent ? '#f0fdf4' : '#f5f3ff',
                    border: `1px solid ${isStudent ? '#a7f3d0' : '#ddd6fe'}`,
                    fontSize: 13.5, lineHeight: 1.7, color: T.text,
                }} dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(log.note) }} />
            </div>
        </div>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// Btn — inline button helper (keeps JSX cleaner)
// ─────────────────────────────────────────────────────────────────────────────
const Btn = ({ children, onClick, variant = 'default', disabled, icon, small, danger }) => {
    const variants = {
        default: { background: '#fff', color: T.muted, border: `1px solid ${T.borderDk}` },
        primary: { background: T.accent, color: '#fff', border: 'none' },
        danger:  { background: '#fef2f2', color: '#b91c1c', border: '1px solid #fca5a5' },
        ghost:   { background: 'none', color: T.muted, border: 'none', padding: '0 4px' },
    };
    const v = variants[danger ? 'danger' : variant];
    return (
        <button onClick={onClick} disabled={disabled} style={{
            ...v,
            padding: small ? '4px 12px' : '6px 16px',
            borderRadius: 6, cursor: disabled ? 'not-allowed' : 'pointer',
            fontSize: small ? 12 : 13, fontWeight: 600,
            display: 'inline-flex', alignItems: 'center', gap: 5,
            opacity: disabled ? 0.6 : 1, transition: 'all .12s',
        }}>
            {icon && <span style={{ fontSize: small ? 10 : 12 }}>{icon}</span>}
            {children}
        </button>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
export default function RiskInterventionPage() {
    const { hasRole } = useAuth();
    if (!hasRole(['admin', 'coordinator', 'teacher'])) return <Navigate to="/" replace />;
    return <RiskInterventionPageContent />;
}

function RiskInterventionPageContent() {
    const { hasRole, allUsers, allClasses, user, userData } = useAuth();
    const actorId = userData?.auth?.uid;
    const admin = hasRole('admin');
    const scopedClasses = useMemo(() => (allClasses || []).filter(room => admin || (actorId && (room.teacherId === actorId || room.teacherIds?.includes(actorId)))), [allClasses, admin, actorId]);
    const navigate = useNavigate();

    // URL params — /interventions/:studentId/:caseId?
    const { studentId: urlStudentId, caseId: urlCaseId } = useParams();

    // Cases (realtime for selected student)
    const [cases, setCases]             = useState([]);
    const [loadingCases, setLoadingCases] = useState(false);

    // UI state
    const [studentSearch,    setStudentSearch]    = useState('');
    const [statusFilter,     setStatusFilter]     = useState('all');
    const [view,             setView]             = useState('detail'); // 'detail' | 'create'

    // Create form
    const [caseType,   setCaseType]   = useState('parent_call');
    const [formData,   setFormData]   = useState({});
    const [initStatus, setInitStatus] = useState('open');
    const [submitting, setSubmitting] = useState(false);

    // Edit mode
    const [editing,  setEditing]  = useState(false);
    const [editForm, setEditForm] = useState({});

    // Chat
    const [logHtml,    setLogHtml]    = useState('');
    const [logSending, setLogSending] = useState(false);
    const logEndRef = useRef(null);

    // Guard


    // ── Students (chỉ những học sinh đã được gắn ít nhất 1 lớp)
    const students = useMemo(() => {
        if (!allUsers) return [];
        return allUsers
            .filter(u => getRoles(u).includes('student'))
            .map(u => {
                const myClasses = scopedClasses.filter(c => c.studentIds?.includes(u.key));
                return {
                    ...u,
                    classNames: myClasses.map(c => c.className).join(', ') || '—',
                    hasClass: myClasses.length > 0,
                };
            })
            .filter(u => u.hasClass)
            .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
    }, [allUsers, scopedClasses]);

    const filteredStudents = useMemo(() =>
        studentSearch
            ? students.filter(s =>
                s.displayName?.toLowerCase().includes(studentSearch.toLowerCase()) ||
                s.classNames?.toLowerCase().includes(studentSearch.toLowerCase()))
            : students,
    [students, studentSearch]);

    const selectedStudent = useMemo(
        () => students.find(s => s.key === urlStudentId) || null,
        [students, urlStudentId]
    );

    const studentClasses = scopedClasses.filter(room => room.studentIds?.includes(urlStudentId));
    const caseScope = JSON.stringify(studentClasses.map(room => room.key));
    // ── Cases realtime
    useEffect(() => {
        setCases([]); // clear ngay để không còn hiển thị case của học sinh trước đó
        if (!urlStudentId) { return; }
        setLoadingCases(true);
        if (!admin) return subscribeIn('risk_cases', 'classId', JSON.parse(caseScope), rows => {
            setCases(rows.filter(row => row.studentId === urlStudentId)
                .sort((a, b) => new Date(b.createdAt?.toDate?.() ?? b.createdAt) - new Date(a.createdAt?.toDate?.() ?? a.createdAt)));
            setLoadingCases(false);
        }, error => { console.error(error); setLoadingCases(false); }, 1);
        const q = query(
            collection(db, 'risk_cases'),
            where('studentId', '==', urlStudentId),
            orderBy('createdAt', 'desc')
        );
        const unsub = onSnapshot(q, snap => {
            setCases(snap.docs.map(d => ({ key: d.id, ...d.data() })));
            setLoadingCases(false);
        }, err => { console.error(err); setLoadingCases(false); });
        return () => unsub();
    }, [urlStudentId, admin, caseScope]);

    // selectedCase always derived live from cases array
    const selectedCase = useMemo(
        () => cases.find(c => c.key === urlCaseId) || null,
        [cases, urlCaseId]
    );

    // Auto-scroll chat
    useEffect(() => {
        logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [selectedCase?.progressLogs?.length]);

    // When URL changes to a case, exit editing
    useEffect(() => { setEditing(false); }, [urlCaseId]);

    // ── Derived
    const filteredCases = useMemo(() => {
        let list = cases;
        if (statusFilter === 'stale') return list.filter(isStale);
        if (statusFilter !== 'all') list = list.filter(c => c.status === statusFilter);
        return list;
    }, [cases, statusFilter]);

    const openCount  = cases.filter(c => c.status !== 'closed').length;
    const staleCount = cases.filter(isStale).length;

    // ── Navigation helpers
    const goStudent = (sid) => navigate(sid ? `/interventions/${sid}` : '/interventions');
    const goCase    = (sid, cid) => navigate(`/interventions/${sid}/${cid}`);
    const goCreate  = () => {
        setView('create');
        setFormData({});
        setCaseType('parent_call');
        setInitStatus('open');
        navigate(`/interventions/${urlStudentId}`);
    };

    // ── Handlers
    const setField     = useCallback((n, v) => setFormData(f => ({ ...f, [n]: v })), []);
    const setEditField = useCallback((n, v) => setEditForm(f => ({ ...f, [n]: v })), []);

    const handleCreate = async () => {
        const cfg = CASE_CONFIGS[caseType];
        for (const f of cfg.fields.filter(f => f.required)) {
            if (!formData[f.name]) { message.warning(`Vui lòng nhập: ${f.label}`); return; }
        }
        setSubmitting(true);
        try {
            const caseId = genId();
            const now = new Date();
            const safeData = {};
            Object.entries(formData).forEach(([k, v]) => {
                safeData[k] = v?.toDate ? v.toDate().toISOString() : v instanceof Date ? v.toISOString() : v;
            });
            const ref = await addDoc(collection(db, 'risk_cases'), {
                studentId: urlStudentId, classId: studentClasses[0]?.key || '',
                studentName: selectedStudent?.displayName,
                caseId, caseType, caseData: formData, status: initStatus,
                createdBy: actorId || null, createdByName: user?.displayName || 'Admin',
                progressLogs: [{
                    id: genId(),
                    note: "<p> Case được tạo.</p>",
                    createdBy: user?.displayName || 'Admin',
                    createdAt: now, isTeacher: true,
                }],
                createdAt: now, updatedAt: now,
            });
            await addDoc(collection(db, COLLECTIONS.NOTIFICATIONS), {
                receiverId: urlStudentId,
                receiverName: selectedStudent?.displayName,
                title: `[Student Care] Cập nhật mới: ${cfg.label}`,
                message: `Bạn có một hoạt động hỗ trợ mới từ giáo viên — Case: ${caseId}`,
                type: 'intervention', caseType,
                relatedCaseId: caseId, caseDocId: ref.id, caseData: safeData,
                context: caseNotificationContext({ caseId, caseType, caseData: safeData, studentName: selectedStudent?.displayName }),
                senderName: user?.displayName || 'Giáo viên',
                link: '/interventions', isRead: false, createdAt: now,
            });
            message.success(`Đã tạo ${caseId}`);
            setView('detail');
            setFormData({});
            goCase(urlStudentId, ref.id);
        } catch (err) { message.error(err.message); }
        finally { setSubmitting(false); }
    };

    const handleSaveEdit = async () => {
        if (!selectedCase) return;
        setSubmitting(true);
        try {
            await updateDoc(doc(db, 'risk_cases', selectedCase.key), {
                caseData: editForm, updatedAt: new Date(),
            });
            message.success('Đã lưu');
            setEditing(false);
        } catch (err) { message.error(err.message); }
        finally { setSubmitting(false); }
    };

    const handleStatusChange = async (newStatus) => {
        if (!selectedCase) return;
        try {
            await updateDoc(doc(db, 'risk_cases', selectedCase.key), {
                status: newStatus, updatedAt: new Date(),
            });
        } catch (err) { message.error(err.message); }
    };

    const handleDelete = async () => {
        if (!selectedCase) return;
        try {
            await deleteDoc(doc(db, 'risk_cases', selectedCase.key));
            message.success('Đã xóa case');
            navigate(`/interventions/${urlStudentId}`);
        } catch (err) { message.error(err.message); }
    };

    const handleSendLog = async () => {
        if (!stripHtml(logHtml) || !selectedCase) return;
        setLogSending(true);
        try {
            const newLog = {
                id: genId(), note: logHtml,
                createdBy: user?.displayName || 'Admin',
                createdAt: new Date(), isTeacher: true,
            };
            await updateDoc(doc(db, 'risk_cases', selectedCase.key), {
                progressLogs: arrayUnion(newLog),
                updatedAt: new Date(),
            });
            setLogHtml('');
            await addDoc(collection(db, COLLECTIONS.NOTIFICATIONS), {
                receiverId: urlStudentId,
                receiverName: selectedStudent?.displayName,
                title: `Cập nhật case ${selectedCase.caseId}`,
                message: `${user?.displayName || 'Admin'} đã thêm ghi chú mới`,
                type: 'student_request', caseDocId: selectedCase.key, link: '/student-care',
                isRead: false, createdAt: new Date(),
            });
        } catch (err) { message.error(err.message); }
        finally { setLogSending(false); }
    };

    // ─────────────────────────────────────────────────────────────────────────
    // Column 1 — Student list
    // ─────────────────────────────────────────────────────────────────────────
    const ColStudents = () => (
        <div style={{ width: T.col1, flexShrink: 0, borderRight: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', background: T.sidebar }}>
            <div style={{ padding: '14px 12px 10px', borderBottom: `1px solid ${T.border}` }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: T.text, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span></span> Học sinh
                    <span style={{ marginLeft: 'auto', fontSize: 11, color: T.faint, fontWeight: 400 }}>{students.length}</span>
                </div>
                <input
                    placeholder="Tìm tên, lớp..."
                    value={studentSearch}
                    onChange={e => setStudentSearch(e.target.value)}
                    style={{ width: '100%', padding: '6px 10px', borderRadius: 8, border: `1px solid ${T.borderDk}`, fontSize: 12.5, background: '#fff', outline: 'none', boxSizing: 'border-box' }}
                />
            </div>
            <div style={{ flex: 1, overflowY: 'auto' }}>
                {filteredStudents.map(s => {
                    const active = s.key === urlStudentId;
                    return (
                        <div key={s.key} onClick={() => { goStudent(s.key); setView('detail'); }}
                            style={{
                                padding: '10px 12px', cursor: 'pointer',
                                borderBottom: `1px solid ${T.border}`,
                                borderLeft: active ? `3px solid ${T.accent}` : '3px solid transparent',
                                background: active ? '#ede9fe' : 'transparent',
                                transition: 'all .1s',
                            }}>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <Avatar src={s.photoURL} size={30}
                                    style={{ background: '#ddd6fe', color: '#5b21b6', fontWeight: 700, flexShrink: 0, fontSize: 11 }}>
                                    {s.displayName?.[0]}
                                </Avatar>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: active ? 700 : 600, fontSize: 13, color: active ? '#4c1d95' : T.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {s.displayName}
                                    </div>
                                    <div style={{ fontSize: 11, color: T.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {s.classNames}
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );

    // ─────────────────────────────────────────────────────────────────────────
    // Column 2 — Case list
    // ─────────────────────────────────────────────────────────────────────────
    const ColCases = () => (
        <div style={{ width: T.col2, flexShrink: 0, borderRight: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', background: '#fafafa' }}>
            {/* Header */}
            <div style={{ padding: '14px 12px 10px', borderBottom: `1px solid ${T.border}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: T.text, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span></span> Cases
                        {openCount > 0 && <span style={{ fontSize: 11, background: T.accent, color: '#fff', borderRadius: 16, padding: '1px 7px' }}>{openCount}</span>}
                        {staleCount > 0 && <span style={{ fontSize: 11, background: '#fef2f2', color: '#b91c1c', borderRadius: 16, padding: '1px 7px' }}>{staleCount}</span>}
                    </div>
                    <button
                        onClick={() => view === 'create' ? setView('detail') : goCreate()}
                        style={{
                            padding: '4px 12px', borderRadius: 16, border: 'none', cursor: 'pointer',
                            background: view === 'create' ? '#fef2f2' : T.accent,
                            color: view === 'create' ? '#b91c1c' : '#fff',
                            fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4,
                        }}>
                        {view === 'create'
                            ? <><CloseOutlined style={{ fontSize: 10 }} /> Hủy</>
                            : <><PlusOutlined style={{ fontSize: 10 }} /> Tạo mới</>}
                    </button>
                </div>
                <select
                    value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                    style={{ width: '100%', padding: '5px 8px', borderRadius: 6, border: `1px solid ${T.borderDk}`, fontSize: 12, background: '#fff' }}>
                    <option value="all">Tất cả ({cases.length})</option>
                    <option value="open">Mở ({cases.filter(c => c.status === 'open').length})</option>
                    <option value="in_progress">Đang xử lý ({cases.filter(c => c.status === 'in_progress').length})</option>
                    <option value="closed">Đã đóng ({cases.filter(c => c.status === 'closed').length})</option>
                    <option value="stale">Quá hạn ({staleCount})</option>
                </select>
            </div>

            {/* List */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
                {loadingCases ? (
                    <div style={{ padding: 32, textAlign: 'center' }}><Spin size="small" /></div>
                ) : filteredCases.length === 0 ? (
                    <div style={{ padding: 32, textAlign: 'center' }}>
                        <div style={{ fontSize: 28, marginBottom: 8 }}></div>
                        <div style={{ fontSize: 12, color: T.faint }}>Chưa có case nào</div>
                    </div>
                ) : filteredCases.map(c => {
                    const cfg   = CASE_CONFIGS[c.caseType] || CASE_CONFIGS.other;
                    const active = c.key === urlCaseId;
                    const staleCase = isStale(c);
                    const logs  = c.progressLogs || [];
                    const last  = logs[logs.length - 1];
                    const hasStudentReply = logs.some(l => l.isStudentResponse);
                    return (
                        <div key={c.key}
                            onClick={() => { setView('detail'); goCase(urlStudentId, c.key); }}
                            style={{
                                padding: '12px 12px', cursor: 'pointer',
                                borderBottom: `1px solid ${T.border}`,
                                borderLeft: active ? `3px solid ${cfg.color}` : staleCase ? '3px solid #fca5a5' : '3px solid transparent',
                                background: active ? cfg.bg : staleCase ? '#fff5f5' : '#fff',
                                transition: 'all .1s',
                            }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 6 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, flex: 1, minWidth: 0 }}>
                                    <span style={{ fontSize: 16, flexShrink: 0 }}>{cfg.icon}</span>
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ fontWeight: 700, fontSize: 12.5, color: cfg.color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {cfg.label}
                                        </div>
                                        <div style={{ fontSize: 10.5, color: T.faint, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{c.caseId}</div>
                                    </div>
                                </div>
                                <StatusPill status={c.status} />
                            </div>

                            {last && (
                                <div style={{ fontSize: 11.5, color: T.muted, background: '#f3f4f6', borderRadius: 6, padding: '5px 8px', marginBottom: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {last.isStudentResponse ? "HS: " : "GV: "}
                                    {stripHtml(last.note).slice(0, 55)}
                                </div>
                            )}

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                    <MessageOutlined style={{ fontSize: 10, color: T.faint }} />
                                    <span style={{ fontSize: 11, color: T.faint }}>{logs.length}</span>
                                    {hasStudentReply && (
                                        <span style={{ fontSize: 10, background: '#dcfce7', color: '#059669', borderRadius: 10, padding: '1px 6px', fontWeight: 700 }}>Phản hồi</span>
                                    )}
                                    {staleCase && (
                                        <span style={{ fontSize: 10, background: '#fef2f2', color: '#b91c1c', borderRadius: 10, padding: '1px 6px', fontWeight: 700 }}>Quá hạn</span>
                                    )}
                                </div>
                                <span style={{ fontSize: 10, color: T.faint }}>{fromNow(c.updatedAt || c.createdAt)}</span>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );

    // ─────────────────────────────────────────────────────────────────────────
    // Column 3a — Create form
    // ─────────────────────────────────────────────────────────────────────────
    const ColCreate = () => {
        const cfg = CASE_CONFIGS[caseType];
        return (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {/* Action bar */}
                <div style={{ padding: '10px 28px', borderBottom: `1px solid ${T.border}`, background: '#fff', flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button onClick={() => setView('detail')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.muted, display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, padding: 0 }}>
                            <ArrowLeftOutlined style={{ fontSize: 11 }} /> Danh sách
                        </button>
                        <span style={{ color: T.faint }}>/</span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Tạo case mới</span>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <Btn onClick={() => setView('detail')}>Hủy</Btn>
                        <Btn variant="primary" onClick={handleCreate} disabled={submitting}>
                            {submitting ? 'Đang tạo...' : '✓ Tạo Case'}
                        </Btn>
                    </div>
                </div>

                <div style={{ flex: 1, overflowY: 'auto', padding: '28px 28px' }}>
                    {/* Type + status header */}
                    <div style={{ display: 'flex', gap: 16, marginBottom: 28, padding: '20px 24px', background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1 }}>
                            <span style={{ fontSize: 32 }}>{cfg.icon}</span>
                            <div>
                                <div style={{ fontSize: 11, fontWeight: 700, color: T.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 3 }}>Phiếu hỗ trợ</div>
                                <select value={caseType}
                                    onChange={e => { setCaseType(e.target.value); setFormData({}); }}
                                    style={{ fontSize: 15, fontWeight: 700, color: cfg.color, background: 'transparent', border: 'none', outline: 'none', cursor: 'pointer' }}>
                                    {Object.entries(CASE_CONFIGS).map(([k, v]) => (
                                        <option key={k} value={k}>{v.icon} {v.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: T.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 3 }}>Trạng thái</div>
                            <select value={initStatus} onChange={e => setInitStatus(e.target.value)}
                                style={{ padding: '6px 12px', borderRadius: 16, border: `1px solid ${T.borderDk}`, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: STATUS[initStatus]?.bg, color: STATUS[initStatus]?.color }}>
                                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                            </select>
                        </div>
                    </div>

                    {/* 1 nội dung / dòng */}
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                        {cfg.fields.map(f => (
                            <div key={f.name} style={{ marginBottom: 20 }}>
                                <FieldLabel required={f.required}>{f.label}</FieldLabel>
                                <FieldInput field={f} value={formData[f.name]} onChange={setField} />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    };

    // ─────────────────────────────────────────────────────────────────────────
    // Column 3b — Case detail + Chatter
    // ─────────────────────────────────────────────────────────────────────────
    const ColDetail = () => {
        if (!selectedCase) return (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: T.faint }}>
                <MessageOutlined style={{ fontSize: 40, color: '#d1d5db' }} />
                <div style={{ fontSize: 14 }}>{urlStudentId ? 'Chọn một case để xem chi tiết' : 'Chọn học sinh để bắt đầu'}</div>
                {urlStudentId && (
                    <button onClick={goCreate} style={{ marginTop: 4, padding: '8px 20px', borderRadius: 8, border: 'none', background: T.accent, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
                        + Tạo case đầu tiên
                    </button>
                )}
            </div>
        );

        const cfg  = CASE_CONFIGS[selectedCase.caseType] || CASE_CONFIGS.other;
        const logs = selectedCase.progressLogs || [];

        return (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

                {/* Action bar */}
                <div style={{ padding: '10px 28px', borderBottom: `1px solid ${T.border}`, background: '#fff', flexShrink: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 22 }}>{cfg.icon}</span>
                            <div>
                                <div style={{ fontWeight: 700, fontSize: 15, color: cfg.color }}>{cfg.label}</div>
                                <div style={{ fontSize: 11, color: T.faint, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                                    {selectedCase.caseId} · {selectedCase.createdByName} · {fmt(selectedCase.createdAt, 'DD/MM/YYYY HH:mm')}
                                </div>
                            </div>
                        </div>

                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            {/* Odoo pipeline status */}
                            <div style={{ display: 'flex', gap: 2 }}>
                                {Object.entries(STATUS).map(([k, v]) => (
                                    <button key={k} onClick={() => handleStatusChange(k)} style={{
                                        padding: '5px 12px', borderRadius: 16,
                                        border: `1px solid ${selectedCase.status === k ? v.dot : T.borderDk}`,
                                        background: selectedCase.status === k ? v.bg : '#fff',
                                        color: selectedCase.status === k ? v.color : T.muted,
                                        cursor: 'pointer', fontSize: 12,
                                        fontWeight: selectedCase.status === k ? 700 : 500,
                                    }}>{v.label}</button>
                                ))}
                            </div>
                            <div style={{ width: 1, height: 20, background: T.border }} />
                            {!editing ? (
                                <>
                                    <Btn small icon={<EditOutlined />} onClick={() => { setEditing(true); setEditForm({ ...selectedCase.caseData }); }}>Sửa</Btn>
                                    <Popconfirm title="Xóa case này?" okType="danger" onConfirm={handleDelete}>
                                        <Btn small danger icon={<DeleteOutlined />}>Xóa</Btn>
                                    </Popconfirm>
                                </>
                            ) : (
                                <>
                                    <Btn small variant="primary" onClick={handleSaveEdit} disabled={submitting}>
                                        {submitting ? 'Đang lưu...' : '✓ Lưu'}
                                    </Btn>
                                    <Btn small onClick={() => setEditing(false)}>Hủy</Btn>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* Split: info left | chatter right */}
                <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

                    {/* Left: form fields */}
                    <div style={{ flex: '0 0 50%', overflowY: 'auto', padding: '24px 28px', borderRight: `1px solid ${T.border}` }}>
                        {editing ? (
                            <>
                                <SectionLabel>Chỉnh sửa thông tin</SectionLabel>
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    {cfg.fields.map(f => (
                                        <div key={f.name} style={{ marginBottom: 16 }}>
                                            <FieldLabel required={f.required}>{f.label}</FieldLabel>
                                            <FieldInput field={f} value={editForm[f.name]} onChange={setEditField} />
                                        </div>
                                    ))}
                                </div>
                            </>
                        ) : (
                            <>
                                <SectionLabel>Thông tin hỗ trợ</SectionLabel>
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    {cfg.fields.map(f => (
                                        <div key={f.name} style={{ marginBottom: 18 }}>
                                            <FieldLabel>{f.label}</FieldLabel>
                                            <FieldDisplay field={f} value={selectedCase.caseData?.[f.name]} />
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}
                    </div>

                    {/* Right: Odoo Chatter */}
                    <div style={{ flex: '0 0 50%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

                        {/* Chatter header */}
                        <div style={{ padding: '10px 20px', borderBottom: `1px solid ${T.border}`, background: '#fafafa', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <MessageOutlined style={{ color: T.muted, fontSize: 13 }} />
                            <span style={{ fontSize: 12.5, fontWeight: 700, color: T.muted }}>Nhật ký hỗ trợ</span>
                            <span style={{ fontSize: 11, background: '#e5e7eb', color: T.muted, borderRadius: 10, padding: '1px 7px' }}>{logs.length}</span>
                            {logs.some(l => l.isStudentResponse) && (
                                <span style={{ fontSize: 10.5, background: '#dcfce7', color: '#059669', borderRadius: 16, padding: '2px 8px', fontWeight: 700 }}>✓ HS đã phản hồi</span>
                            )}
                        </div>

                        {/* Messages */}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 20px 12px' }}>
                            {logs.length === 0
                                ? <div style={{ textAlign: 'center', color: T.faint, fontSize: 13, paddingTop: 40 }}>Chưa có ghi chú. Nhập bên dưới.</div>
                                : logs.map(l => <ChatBubble key={l.id} log={l}
                                    photoURL={allUsers?.find(user => user.key === supportLogAuthorId(l, selectedCase))?.photoURL} />)
                            }
                            <div ref={logEndRef} />
                        </div>

                        {/* Soạn phản hồi */}
                        <div style={{ padding: '12px 20px', borderTop: `1px solid ${T.border}`, background: '#fff', flexShrink: 0 }}>
                            <div style={{ marginBottom: 10 }}>
                                <RichTextEditor
                                    value={logHtml}
                                    onChange={setLogHtml}
                                    placeholder="Thêm ghi chú tiến trình..."
                                />
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <span style={{ fontSize: 11, color: T.faint }}>Học sinh nhận thông báo ngay khi gửi</span>
                                <Btn
                                    variant="primary"
                                    onClick={handleSendLog}
                                    disabled={logSending || !stripHtml(logHtml)}
                                    icon={<SendOutlined />}
                                >
                                    {logSending ? 'Đang gửi...' : 'Gửi ghi chú'}
                                </Btn>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    // ─────────────────────────────────────────────────────────────────────────
    // Root render
    // ─────────────────────────────────────────────────────────────────────────
    return (
        <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: T.canvas, fontFamily: "var(--ui-font, Inter, sans-serif)", overflow: 'hidden' }}>

            {/* Top breadcrumb bar */}
            <div style={{ height: 52, flexShrink: 0, background: '#fff', borderBottom: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'linear-gradient(135deg, #875bf7, #b45cf4)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <WarningOutlined style={{ color: '#fff', fontSize: 14 }} />
                </div>
                <span style={{ fontWeight: 700, fontSize: 15, color: T.text }}>Student Care</span>

                {selectedStudent && (
                    <>
                        <span style={{ color: T.faint, fontSize: 13 }}>/</span>
                        <button
                            onClick={() => navigate(`/interventions/${urlStudentId}`)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, padding: 0 }}>
                            <Avatar src={selectedStudent.photoURL} size={22}
                                style={{ background: '#ddd6fe', color: '#5b21b6', fontSize: 10, fontWeight: 700 }}>
                                {selectedStudent.displayName?.[0]}
                            </Avatar>
                            <span style={{ fontSize: 13.5, fontWeight: 700, color: T.text }}>{selectedStudent.displayName}</span>
                            <span style={{ fontSize: 12, color: T.muted }}>{selectedStudent.classNames}</span>
                        </button>
                    </>
                )}

                {selectedCase && view === 'detail' && (
                    <>
                        <span style={{ color: T.faint, fontSize: 13 }}>/</span>
                        <span style={{ fontSize: 12, color: T.muted, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{selectedCase.caseId}</span>
                        <StatusPill status={selectedCase.status} />
                    </>
                )}

                {view === 'create' && (
                    <>
                        <span style={{ color: T.faint, fontSize: 13 }}>/</span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: T.accent }}>Tạo case mới</span>
                    </>
                )}

                <div style={{ flex: 1 }} />
                <span style={{ fontSize: 11, color: T.faint }}>{students.length} học sinh · {cases.length} cases</span>
            </div>

            {/* 3-column body */}
            <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
                {ColStudents()}
                {urlStudentId
                    ? <>{ColCases()}{view === 'create' ? ColCreate() : ColDetail()}</>
                    : <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: T.faint }}>
                        <div style={{ fontSize: 48 }}></div>
                        <div style={{ fontSize: 15, fontWeight: 600, color: T.muted }}>Chọn học sinh để bắt đầu</div>
                        <div style={{ fontSize: 13 }}>Tất cả cases và nhật ký hỗ trợ sẽ hiển thị ở đây</div>
                      </div>
                }
            </div>
        </div>
    );
}
