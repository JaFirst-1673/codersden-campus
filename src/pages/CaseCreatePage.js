import { caseNotificationContext } from '../utils/notificationDetails';
import ContentArt from '../components/common/ContentArt';
import { palette } from '../theme/designSystem';
/* ─────────────────────────────────────────────────────────────────────────────
   File: src/pages/CaseCreatePage.js
   Route: /interventions/new
   Giáo viên/admin tạo case can thiệp mới — chọn học sinh + loại case + điền
   thông tin. Sau khi tạo, tự động gửi thông báo realtime cho học sinh.
────────────────────────────────────────────────────────────────────────────── */
import React, { useMemo, useState } from 'react';
import { message, Select  } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import { ArrowLeftOutlined, CheckOutlined } from '@ant-design/icons';
import { SearchOutlined } from '../theme/outlinedIcons';
import { addDoc, collection } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { COLLECTIONS } from '../services/firebase/collections';
import { useAuth } from '../context/UserContext';
import { getRoles } from '../utils/roles';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
    CASE_CONFIGS, STATUS, TEACHER_CREATABLE_TYPES, MAIN_STATUS_FLOW, genId, fmt,
} from '../config/caseConfig';
import { SC_THEME_CSS, SC } from '../config/studentCareTheme';

// import động — tránh vòng lặp import với RichTextEditor
import RichTextEditor from '../components/RichTextEditor';

const T = {
    border: palette.border, borderDk: '#d1d5db', text: palette.text,
    muted: '#6b7280', faint: '#9ca3af', accent: '#875bf7', accentBg: '#f5f3ff',
};

const baseInput = {
    width: '100%', padding: '6px 10px', height: 34, borderRadius: 6,
    border: `1px solid ${T.borderDk}`, fontSize: 13.5, background: '#fff',
    outline: 'none', boxSizing: 'border-box', color: T.text,
};

const FieldLabel = ({ children, required }) => (
    <div style={{ fontSize: 11, fontWeight: 700, color: T.faint, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 5 }}>
        {children}{required && <span style={{ color: '#ef4444', marginLeft: 3 }}>*</span>}
    </div>
);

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
        <RichTextEditor value={value || ''} onChange={set} placeholder={field.placeholder || field.label} />
    );
    return (
        <input type="text" style={baseInput} value={value || ''} onChange={e => set(e.target.value)}
            placeholder={field.placeholder || field.label} />
    );
};

export default function CaseCreatePage() {
    const { hasRole } = useAuth();
    if (!hasRole(['admin', 'coordinator', 'teacher'])) return <Navigate to="/" replace />;
    return <CaseCreatePageContent />;
}

function CaseCreatePageContent() {
    const { hasRole, allUsers, allClasses, userData } = useAuth();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const presetStudentId = searchParams.get('studentId') || null;



    const currentUid  = userData?.auth?.uid || null;
    const currentName = userData?.firestore?.displayName || userData?.auth?.displayName || 'Giáo viên';

    const admin = hasRole('admin');
    const scopedClasses = useMemo(() => (allClasses || []).filter(room => admin ||
        (currentUid && (room.teacherId === currentUid || room.teacherIds?.includes(currentUid)))), [allClasses, admin, currentUid]);
    const students = useMemo(() => {
        if (!allUsers) return [];
        return allUsers
            .filter(u => getRoles(u).includes('student'))
            .map(u => {
                const myClasses = scopedClasses.filter(c => c.studentIds?.includes(u.key));
                return { ...u, classes: myClasses, classNames: myClasses.map(c => c.className).join(', ') || '—' };
            })
            .filter(student => admin || student.classes.length)
            .sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
    }, [allUsers, admin, scopedClasses]);

    const [studentSearch, setStudentSearch] = useState('');
    const [studentId, setStudentId] = useState(presetStudentId);
    const filteredStudents = useMemo(() =>
        studentSearch
            ? students.filter(s => s.displayName?.toLowerCase().includes(studentSearch.toLowerCase()) || s.classNames?.toLowerCase().includes(studentSearch.toLowerCase()))
            : students,
    [students, studentSearch]);
    const selectedStudent = students.find(s => s.key === studentId) || null;

    const [caseType, setCaseType] = useState(TEACHER_CREATABLE_TYPES[0]);
    const [formData, setFormData] = useState({});
    const [initStatus, setInitStatus] = useState('new_request');
    const [submitting, setSubmitting] = useState(false);
    const cfg = CASE_CONFIGS[caseType];
    const setField = (n, v) => setFormData(f => ({ ...f, [n]: v }));

    const handleCreate = async () => {
        if (!studentId) { message.warning('Vui lòng chọn học sinh'); return; }
        for (const f of cfg.fields.filter(f => f.required)) {
            if (!formData[f.name]) { message.warning(`Vui lòng nhập: ${f.label}`); return; }
        }
        setSubmitting(true);
        try {
            const now = new Date();
            const caseId = genId();
            // Serialize Date objects trong formData thành ISO string để lưu an toàn
            // vào notification (không lưu trực tiếp Date/Timestamp lồng nhau).
            const safeData = {};
            Object.entries(formData).forEach(([k, v]) => {
                safeData[k] = v?.toDate ? v.toDate().toISOString() : v instanceof Date ? v.toISOString() : v;
            });
            const ref = await addDoc(collection(db, COLLECTIONS.RISK_CASES), {
                studentId, studentName: selectedStudent?.displayName, classId:
                    (selectedStudent?.classes.find(room => room.key === searchParams.get('classId')) || selectedStudent?.classes[0])?.key || '',
                caseId, caseType, caseData: formData, status: initStatus,
                createdBy: currentUid, createdByName: currentName,
                responsibleId: currentUid, responsibleName: currentName,
                progressLogs: [{
                    id: genId(), note: 'Case được tạo.', kind: 'created', isSystemLog: true,
                    createdBy: currentName, createdAt: now, isTeacher: true,
                }],
                createdAt: now, updatedAt: now,
            });
            await addDoc(collection(db, COLLECTIONS.NOTIFICATIONS), {
                receiverId: studentId, receiverName: selectedStudent?.displayName,
                title: `[Student Care] Cập nhật mới: ${cfg.label}`,
                message: `Bạn có một hoạt động hỗ trợ mới từ giáo viên — Case: ${caseId}`,
                type: 'intervention', caseType, relatedCaseId: caseId, caseDocId: ref.id, caseData: safeData,
                context: caseNotificationContext({ caseId, caseType, caseData: safeData, studentName: selectedStudent?.displayName }),
                senderName: currentName, link: '/student-care', isRead: false, createdAt: now,
            });
            message.success(`Đã tạo ${caseId}`);
            navigate(`/interventions/${ref.id}`);
        } catch (err) { message.error(err.message); }
        finally { setSubmitting(false); }
    };

    return (
        <div className="sc-wrapper sc-fade" style={{ padding: '22px 28px 50px', width: '100%', boxSizing: 'border-box', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
            <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS }} />

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22 }}>
                <button onClick={() => navigate('/interventions')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: SC.muted, display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, padding: 0, fontWeight: 600 }}>
                    <ArrowLeftOutlined style={{ fontSize: 11 }} /> Danh sách
                </button>
                <span style={{ color: SC.faint }}>/</span>
                <span className="sc-gradient-text" style={{ fontSize: 19, fontWeight: 700 }}><ContentArt name="care" /> Tạo case mới</span>
            </div>

            <div className="cd-form-panel" style={{ maxWidth: 760 }}>
                {/* Student picker */}
                <div className="sc-glass" style={{ borderRadius: 10, padding: 22, marginBottom: 20 }}>
                    <FieldLabel required>Học sinh</FieldLabel>
                    {selectedStudent ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', background: SC.primaryBg, borderRadius: 10, border: `1px solid ${SC.primaryBorder}` }}>
                            <Avatar src={selectedStudent.photoURL} size={36} style={{ background: 'linear-gradient(135deg,#ddd6fe,#c4b5fd)', color: '#5b21b6', fontWeight: 700, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>{selectedStudent.displayName?.[0]}</Avatar>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 700, fontSize: 14, color: SC.text }}>{selectedStudent.displayName}</div>
                                <div style={{ fontSize: 11.5, color: SC.muted, fontWeight: 600 }}>{selectedStudent.classNames}</div>
                            </div>
                            <button onClick={() => setStudentId(null)} style={{ background: 'none', border: 'none', color: SC.primary, cursor: 'pointer', fontSize: 12.5, fontWeight: 700 }}>Đổi</button>
                        </div>
                    ) : (
                        <>
                            <div style={{ position: 'relative', marginBottom: 10 }}>
                                <SearchOutlined style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: SC.faint, fontSize: 13, zIndex: 1 }} />
                                <input className="sc-input" placeholder="Tìm tên học sinh, lớp..." value={studentSearch} onChange={e => setStudentSearch(e.target.value)}
                                    style={{ ...baseInput, height: 38, paddingLeft: 34, borderRadius: 10 }} />
                            </div>
                            <div className="sc-scrollbar" style={{ maxHeight: 240, overflowY: 'auto', border: `1px solid ${SC.border}`, borderRadius: 10 }}>
                                {filteredStudents.slice(0, 50).map(s => (
                                    <div key={s.key} onClick={() => setStudentId(s.key)}
                                        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', cursor: 'pointer', borderBottom: `1px solid ${SC.border}`, transition: 'background .12s' }}
                                        onMouseEnter={e => e.currentTarget.style.background = '#faf9ff'}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                        <Avatar src={s.photoURL} size={28} style={{ background: 'linear-gradient(135deg,#ddd6fe,#c4b5fd)', color: '#5b21b6', fontSize: 11, fontWeight: 700 }}>{s.displayName?.[0]}</Avatar>
                                        <div style={{ fontSize: 13, fontWeight: 700, color: SC.text }}>{s.displayName}</div>
                                        <div style={{ fontSize: 11.5, color: SC.muted, marginLeft: 'auto', fontWeight: 600 }}>{s.classNames}</div>
                                    </div>
                                ))}
                                {filteredStudents.length === 0 && <div style={{ padding: 18, textAlign: 'center', color: SC.faint, fontSize: 12.5 }}>Không tìm thấy học sinh</div>}
                            </div>
                        </>
                    )}
                </div>

                {/* Type + status */}
                <div className="sc-glass" style={{ display: 'flex', gap: 16, marginBottom: 20, padding: '20px 24px', borderRadius: 10, alignItems: 'center', flexWrap: 'wrap', borderLeft: `4px solid ${cfg.color}` }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 240 }}>
                        <div style={{ width: 48, height: 48, borderRadius: 10, background: cfg.bg, border: `1px solid ${cfg.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <cfg.icon style={{ fontSize: 22, color: cfg.color }} />
                        </div>
                        <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: SC.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 }}>Loại case</div>
                            <Select
                                value={caseType} onChange={v => { setCaseType(v); setFormData({}); }}
                                bordered={false} style={{ minWidth: 240 }}
                                popupMatchSelectWidth={false}
                                options={TEACHER_CREATABLE_TYPES.map(k => {
                                    const Icon = CASE_CONFIGS[k].icon;
                                    return {
                                        value: k,
                                        label: <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}><Icon style={{ color: CASE_CONFIGS[k].color }} />{CASE_CONFIGS[k].label}</span>,
                                    };
                                })}
                            />
                        </div>
                    </div>
                    <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: SC.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 }}>Trạng thái ban đầu</div>
                        <select value={initStatus} onChange={e => setInitStatus(e.target.value)}
                            style={{ padding: '7px 14px', borderRadius: 16, border: `1px solid ${STATUS[initStatus]?.dot}55`, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: STATUS[initStatus]?.bg, color: STATUS[initStatus]?.color }}>
                            {MAIN_STATUS_FLOW.map(k => <option key={k} value={k}>{STATUS[k].label}</option>)}
                        </select>
                    </div>
                </div>

                {/* Fields */}
                <div className="sc-glass" style={{ borderRadius: 10, padding: 24, marginBottom: 20 }}>
                    {cfg.fields.map(f => (
                        <div key={f.name} style={{ marginBottom: 20 }}>
                            <FieldLabel required={f.required}>{f.label}</FieldLabel>
                            <FieldInput field={f} value={formData[f.name]} onChange={setField} />
                        </div>
                    ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                    <button onClick={() => navigate('/interventions')} style={{ padding: '10px 22px', borderRadius: 10, border: `1px solid ${SC.borderDk}`, background: '#fff', color: SC.muted, fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>Hủy</button>
                    <button onClick={handleCreate} disabled={submitting} className="sc-btn-glow"
                        style={{ padding: '10px 24px', borderRadius: 10, fontSize: 13.5, fontWeight: 700, cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.7 : 1, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {submitting ? 'Đang tạo...' : <><CheckOutlined /> Tạo Case</>}
                    </button>
                </div>
            </div>
        </div>
    );
}