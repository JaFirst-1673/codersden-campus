import ContentEmpty from '../components/common/ContentEmpty';
import { CaseColumns, CaseField, CaseStatusBadge, CaseWorkspace } from '../components/common/CaseWorkspace';
import CaseToolbar from '../components/common/CaseToolbar';
import CaseJournalEntry from '../components/common/CaseJournalEntry';
import { learnerLessonsPath } from '../services/firebase/learnerLessons';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { palette } from '../theme/designSystem';
/* ─────────────────────────────────────────────────────────────────────────────
   File: src/pages/StudentSupportPage.js
   Route: /student-care
   "Student Care" (phía học sinh) — xem TẤT CẢ case liên quan tới mình (giáo
   viên tạo/cảnh báo + yêu cầu mình tự gửi), gửi yêu cầu hỗ trợ mới, và
   lognote phản hồi giáo viên. Học sinh KHÔNG được sửa/xoá case sau khi tạo —
   chỉ được thêm lognote. Mọi thứ realtime (Firestore onSnapshot), giống chat.
────────────────────────────────────────────────────────────────────────────── */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, message, Spin } from 'antd';
import { ArrowLeftOutlined, PlusOutlined, CheckOutlined } from '@ant-design/icons';
import {
    UserOutlined, TeamOutlined, BookOutlined, CalendarOutlined, WarningOutlined,
} from '../theme/outlinedIcons';
import {
    addDoc, collection, onSnapshot, query, where,
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { COLLECTIONS } from '../services/firebase/collections';
import { useAuth } from '../context/UserContext';
import useClassTeacherAvatars from '../hooks/useClassTeacherAvatars';
import { supportLogAuthorId } from '../utils/supportLogAuthor';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useUrlState } from '../utils/useUrlState';
import RichTextEditor from '../components/RichTextEditor';
import SupportResponseForm from '../components/SupportResponseForm';
import {
    CASE_CONFIGS, STATUS, SUPPORT_TOPICS, genId, fmt, fromNow, stripHtml,
    computeStudentProgress, normalizeStatus,
} from '../config/caseConfig';
import { SC_THEME_CSS, SC } from '../config/studentCareTheme';

const T = {
    border: palette.border, borderDk: '#d1d5db', text: palette.text,
    muted: '#475569', faint: '#475569', accent: '#0f766e', accentBg: '#f0fdfa',
};

const baseInput = {
    width: '100%', padding: '6px 10px', minHeight: 34, borderRadius: 8,
    border: `1px solid ${T.borderDk}`, fontSize: 13.5, background: '#fff',
    boxSizing: 'border-box', color: T.text,
};

export default function StudentSupportPage() {
    const { hasRole } = useAuth();
    if (!hasRole(['student', 'parent'])) return <Navigate to="/" replace />;
    return <StudentSupportPageContent />;
}

function StudentSupportPageContent() {
    const { hasRole, userData, allClasses, allUsers } = useAuth();



    const studentId = hasRole('student') ? userData?.auth?.uid : userData?.firestore?.studentId;
    const myDisplayName = userData?.firestore?.displayName || userData?.auth?.displayName || 'Học sinh';
    const isParentView = hasRole('parent') && !hasRole('student');

    // ── Realtime: toàn bộ case của học sinh này
    const [cases, setCases]     = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        setLoadError(false);
        setLoading(true);
        if (!studentId) { setLoading(false); return; }
        const q = query(collection(db, COLLECTIONS.RISK_CASES), where('studentId', '==', studentId));
        const unsub = onSnapshot(q, snap => {
            const list = snap.docs.map(d => ({ key: d.id, ...d.data(), status: normalizeStatus(d.data().status) }))
                .sort((a, b) => (b.updatedAt?.toDate?.() || new Date(b.updatedAt)) - (a.updatedAt?.toDate?.() || new Date(a.updatedAt)));
            setCases(list);
            setLoading(false);
        }, () => { setLoadError(true); setLoading(false); });
        return () => unsub();
    }, [studentId, retry]);

    // ── Lessons của học sinh — để tự động tính Học phần + Buổi gần nhất
    const [studentLessons, setStudentLessons] = useState([]);
    const [myClassName, setMyClassName]       = useState('');
    useEffect(() => {
        const myClasses = allClasses.filter(c => c.studentIds?.includes(studentId));
        setMyClassName(myClasses.map(c => c.className).join(', '));
        setStudentLessons([]);
        if (!studentId) return;
        return subscribeIn(learnerLessonsPath(studentId), 'classId', myClasses.map(c => c.key), rows => {
            setStudentLessons(rows.map(row => ({ ...row, startHocPhan: myClasses.find(c => c.key === row.classId)?.startHocPhan })));
        });
    }, [studentId, allClasses]);

    // ── View state (URL-synced)
    const [view] = useUrlState('view', 'list');   // list | create | detail
    const [caseId] = useUrlState('caseId', null);
    const [statusFilter, setStatusFilter] = useUrlState('status', 'all');
    const [sourceFilter, setSourceFilter] = useUrlState('source', 'all'); // all | mine | teacher
    // Điều hướng nhiều tham số URL CÙNG LÚC phải gộp thành 1 lệnh setSearchParams
    // duy nhất — gọi useUrlState's setValue nhiều lần liên tiếp (như setView rồi
    // setCaseId) sẽ bị lệnh sau ghi đè mất lệnh trước vì cả 2 đều tính trên URL
    // cũ (React Router chưa kịp cập nhật giữa 2 lần gọi trong cùng 1 hàm).
    const [, setSearchParams] = useSearchParams();

    // ── Create form
    const [topic, setTopic] = useState('');
    const [description, setDescription] = useState('');
    const [submitting, setSubmitting] = useState(false);
    // Giữ tạm bản ghi vừa tạo để hiển thị NGAY, không phải đợi Firestore
    // onSnapshot đồng bộ về (tránh tình trạng bấm gửi xong "rớt" lại màn hình
    // danh sách vì case mới chưa kịp có trong state `cases`).
    const [justCreated, setJustCreated] = useState(null);

    const goCreate = () => {
        setTopic(''); setDescription('');
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('view', 'create'); next.delete('caseId');
            return next;
        });
    };
    const goList = () => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('view', 'list'); next.delete('caseId');
            return next;
        });
    };
    const goDetail = (id) => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.set('view', 'detail'); next.set('caseId', id);
            return next;
        });
    };

    const selectedCase = useMemo(
        () => cases.find(c => c.key === caseId || c.caseId === caseId) || (justCreated?.key === caseId ? justCreated : null),
        [cases, caseId, justCreated]
    );
    const caseClasses = selectedCase && allClasses.filter(room => room.studentIds?.includes(studentId));
    const caseClassId = selectedCase?.classId || caseClasses?.find(room => room.className === selectedCase.className)?.key
        || (caseClasses?.length === 1 ? caseClasses[0].key : undefined);
    const teacherAvatars = useClassTeacherAvatars(view === 'detail' ? caseClassId : undefined);
    // Case thật đã về tới state `cases` từ Firestore → không cần bản tạm nữa
    useEffect(() => {
        if (justCreated && cases.some(c => c.key === justCreated.key)) setJustCreated(null);
    }, [cases, justCreated]);

    const filtered = useMemo(() => {
        let list = cases;
        if (statusFilter !== 'all') list = list.filter(c => c.status === statusFilter);
        if (sourceFilter === 'mine')    list = list.filter(c => c.caseType === 'student_request');
        if (sourceFilter === 'teacher') list = list.filter(c => c.caseType !== 'student_request');
        return list;
    }, [cases, statusFilter, sourceFilter]);

    // ── Create form

    const handleSubmitRequest = async () => {
        if (!topic) { message.warning('Vui lòng chọn chủ đề'); return; }
        if (!stripHtml(description)) { message.warning('Vui lòng nhập mô tả chi tiết'); return; }
        setSubmitting(true);
        try {
            const now = new Date();
            const caseIdStr = genId();
            const { currentHP, lastBuoi } = computeStudentProgress(studentLessons);
            const caseData = {
                studentId, studentName: myDisplayName, className: myClassName,
                classId: allClasses.find(room => room.studentIds?.includes(studentId))?.key || '',
                hocPhan: currentHP || null, lastBuoi: lastBuoi || null,
                caseId: caseIdStr, caseType: 'student_request',
                caseData: { topic, description }, status: 'new_request',
                createdBy: studentId, createdByName: myDisplayName, createdByRole: 'student',
                responsibleId: null, responsibleName: null,
                progressLogs: [{
                    id: genId(), note: `Học sinh đã gửi yêu cầu hỗ trợ: <b>${topic}</b>`,
                    kind: 'submitted', isSystemLog: true,
                    createdBy: myDisplayName, createdAt: now, isStudentResponse: true,
                }],
                createdAt: now, updatedAt: now,
            };
            const ref = await addDoc(collection(db, COLLECTIONS.RISK_CASES), caseData);

            // Hiển thị NGAY case vừa tạo — không đợi Firestore onSnapshot đồng bộ về.
            setJustCreated({ key: ref.id, ...caseData });
            message.success('Đã gửi yêu cầu hỗ trợ');
            goDetail(ref.id);

        } catch (err) { message.error(err.message); }
        finally { setSubmitting(false); }
    };

    // ── Chatter (reply)
    const journalRef = useRef(null);
    useEffect(() => {
        const journal = journalRef.current;
        if (view === 'detail' && journal) journal.scrollTop = journal.scrollHeight;
    }, [view, selectedCase?.key, selectedCase?.progressLogs?.length]);

    if (!studentId) return (
        <div className="sc-wrapper" style={{ minHeight: '100%', padding: 60, textAlign: 'center', color: T.faint }}>
            <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS }} />
            {isParentView ? 'Chưa liên kết học sinh với tài khoản phụ huynh.' : 'Không xác định được học sinh.'}
        </div>
    );

    // ── VIEW: CREATE ──────────────────────────────────────────────────────────
    if (view === 'create') {
        const { currentHP, lastBuoi } = computeStudentProgress(studentLessons);
        return (
            <div className="sc-wrapper sc-fade" style={{ width: '100%', boxSizing: 'border-box', padding: '22px 28px 50px', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS }} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 22 }}>
                    <button onClick={goList} style={{ background: 'none', border: 'none', cursor: 'pointer', color: SC.muted, display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, padding: 0, fontWeight: 600 }}>
                        <ArrowLeftOutlined style={{ fontSize: 11 }} /> Hỗ trợ học tập
                    </button>
                    <span style={{ color: T.muted }}>/</span>
                    <span className="sc-gradient-text" style={{ fontSize: 19, fontWeight: 700 }}>Gửi yêu cầu hỗ trợ</span>
                </div>

                <div className="sc-glass" style={{ borderRadius: 10, padding: 24, maxWidth: 640 }}>
                    <div style={{ display: 'flex', gap: 16, fontSize: 12, color: T.accent, marginBottom: 22, padding: '12px 16px', background: T.accentBg, borderRadius: 10, flexWrap: 'wrap', border: `1px solid #99f6e4` }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}><UserOutlined /> {myDisplayName}</span>
                        {myClassName && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}><TeamOutlined /> Lớp: {myClassName}</span>}
                        {currentHP && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}><BookOutlined /> Học phần: {currentHP}</span>}
                        {lastBuoi && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}><CalendarOutlined /> Buổi gần nhất: {lastBuoi}</span>}
                    </div>

                    <div style={{ marginBottom: 20 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 7 }}>Chủ đề <span style={{ color: '#ef4444' }}>*</span></div>
                        <select aria-label="Chủ đề" value={topic} onChange={e => setTopic(e.target.value)} style={{ ...baseInput, height: 40, cursor: 'pointer', borderRadius: 10 }}>
                            <option value="">— Chọn chủ đề —</option>
                            {SUPPORT_TOPICS.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                    </div>

                    <div style={{ marginBottom: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: T.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 7 }}>Mô tả chi tiết <span style={{ color: '#ef4444' }}>*</span></div>
                        <RichTextEditor ariaLabel="Mô tả chi tiết" value={description} onChange={setDescription} placeholder="Mô tả cụ thể vấn đề bạn cần hỗ trợ..." />
                    </div>

                    <div style={{ fontSize: 11.5, color: T.muted, marginBottom: 18, display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                        <WarningOutlined /> Sau khi gửi, bạn không thể sửa/xoá yêu cầu này — chỉ có thể thêm ghi chú phản hồi cho giáo viên.
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                        <button onClick={goList} style={{ padding: '10px 22px', borderRadius: 10, border: `1px solid ${SC.borderDk}`, background: '#fff', color: SC.muted, fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>Hủy</button>
                        <button onClick={handleSubmitRequest} disabled={submitting}
                            style={{ padding: '10px 24px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#0f766e,#14b8a6)', color: '#fff', fontSize: 13.5, fontWeight: 700, cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.7 : 1, display: 'inline-flex', alignItems: 'center', gap: 6, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                            {submitting ? 'Đang gửi...' : <><CheckOutlined /> Gửi yêu cầu</>}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // ── VIEW: DETAIL ──────────────────────────────────────────────────────────
    if (loadError) return <Alert type="error" showIcon message="Chưa tải được yêu cầu hỗ trợ"
        action={<Button onClick={() => setRetry(value => value + 1)}>Thử lại</Button>} />;
    if (view === 'detail' && !selectedCase && !loading) return <Alert type="info" showIcon
        message="Không tìm thấy yêu cầu hỗ trợ" action={<Button onClick={goList}>Về danh sách</Button>} />;
    if (view === 'detail' && !selectedCase) {
        // Vừa tạo/điều hướng tới case nhưng dữ liệu realtime chưa kịp đồng bộ về —
        // hiện loading thay vì rớt xuống danh sách một cách im lặng.
        return (
            <div className="sc-wrapper" style={{ minHeight: '100%', padding: 80, textAlign: 'center' }}>
                <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS }} />
                <Spin size="large" />
                <div style={{ marginTop: 14, fontSize: 13, color: T.faint }}>Đang tải case...</div>
            </div>
        );
    }
    if (view === 'detail' && selectedCase) {
        const config = CASE_CONFIGS[selectedCase.caseType] || CASE_CONFIGS.other;
        const logs = selectedCase.progressLogs || [];
        return <CaseWorkspace toolbar={
            <CaseToolbar config={config} code={selectedCase.caseId} onBack={goList}>
                <CaseStatusBadge status={selectedCase.status} />
            </CaseToolbar>
        }>
            <CaseColumns journalRef={journalRef} count={logs.length} information={<>
                <dl className="cd-case-fields">
                    <CaseField label="Ngày tạo">{fmt(selectedCase.createdAt)}</CaseField>
                    {selectedCase.responsibleName && <CaseField label="Người phụ trách">{selectedCase.responsibleName}</CaseField>}
                </dl>
                <dl className="cd-case-fields">
                    {config.fields.filter(field => !field.optional || selectedCase.caseData?.[field.name]).map(field => {
                        const value = selectedCase.caseData?.[field.name];
                        return <CaseField key={field.name} label={field.label} wide={field.type === 'editor'}>
                            {field.type === 'editor'
                                ? <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(value || '—') }} />
                                : value == null || value === '' ? '—' : value}
                        </CaseField>;
                    })}
                </dl>
            </>} journal={logs.length ? logs.map(log => {
                const authorId = supportLogAuthorId(log, selectedCase);
                const isOwn = authorId ? authorId === userData?.auth?.uid
                    : Boolean(log.isStudentResponse && isParentView && log.responderRole === 'parent' && log.createdBy === myDisplayName);
                const photoURL = isOwn ? userData?.firestore?.photoURL
                    : authorId && (allUsers?.find(user => user.key === authorId)?.photoURL || teacherAvatars[authorId]);
                return <CaseJournalEntry key={log.id} log={log} isOwn={isOwn} photoURL={photoURL} />;
            }) : <p style={{ textAlign: 'center', color: SC.muted }}>Chưa có ghi chú.</p>}
                composer={<SupportResponseForm key={selectedCase.key} caseId={selectedCase.key} />} />
        </CaseWorkspace>;
    }

    // ── VIEW: LIST ────────────────────────────────────────────────────────────
    return (
        <div className="sc-wrapper sc-fade" style={{ width: '100%', boxSizing: 'border-box', padding: '22px 28px 50px', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
            <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS }} />
            <div className="cd-page-toolbar">
<button className="sc-btn-glow" onClick={goCreate} style={{ padding: '11px 20px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#0f766e,#14b8a6)', color: '#fff', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                    <PlusOutlined /> Gửi yêu cầu hỗ trợ
                </button>
</div>

            <div className="cd-control-panel sc-glass" style={{ display: 'flex', gap: 10, marginBottom: 18, flexWrap: 'wrap', padding: '12px 14px', borderRadius: 10 }}>
                <select aria-label="Trạng thái yêu cầu" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...baseInput, width: 'auto', height: 34, fontSize: 12.5, cursor: 'pointer', borderRadius: 10 }}>
                    <option value="all">Tất cả trạng thái</option>
                    {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
                <select aria-label="Người gửi yêu cầu" value={sourceFilter} onChange={e => setSourceFilter(e.target.value)} style={{ ...baseInput, width: 'auto', height: 34, fontSize: 12.5, cursor: 'pointer', borderRadius: 10 }}>
                    <option value="all">Tất cả</option>
                    <option value="mine">Yêu cầu tôi đã gửi</option>
                    <option value="teacher">Giáo viên tạo</option>
                </select>
                <span style={{ marginLeft: 'auto', fontSize: 12, color: T.muted, fontWeight: 600, alignSelf: 'center' }} role="status">{filtered.length} yêu cầu</span>
            </div>

            {loading ? (
                <div style={{ padding: 70, textAlign: 'center' }}><Spin size="large" /></div>
            ) : filtered.length === 0 ? (
                <div className="sc-glass" style={{ borderRadius: 10, padding: 20 }}><ContentEmpty artwork="care" description={<span style={{ color: T.muted }}>{cases.length ? "Không có yêu cầu phù hợp" : "Chưa có yêu cầu hỗ trợ"}</span>} /></div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {filtered.map(c => {
                        const cfg = CASE_CONFIGS[c.caseType] || CASE_CONFIGS.other;
                        const lastLog = c.progressLogs?.at(-1);
                        const st = STATUS[c.status] || STATUS.new_request;
                        return (
                            <button type="button" key={c.key} onClick={() => goDetail(c.key)}
                                className="sc-glass sc-card-hover learner-request-card"
                                style={{ borderRadius: 10, padding: '15px 18px', cursor: 'pointer', display: 'flex', gap: 14, alignItems: 'flex-start', borderLeft: `3px solid ${st.dot}` }}
                            >
                                <span style={{ width: 42, height: 42, borderRadius: 10, background: cfg.bg, border: `1px solid ${cfg.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <cfg.icon style={{ fontSize: 18, color: cfg.color }} />
                                </span>
                                <span style={{ display: 'grid', flex: 1, minWidth: 0 }}>
                                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                        <span style={{ fontWeight: 700, fontSize: 14, color: SC.text }}>{(c.caseType === 'student_request' || cfg.automatic) && c.caseData?.topic ? c.caseData.topic : cfg.label}</span>
                                        <span style={{
                                            display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 10px', borderRadius: 16,
                                            fontSize: 10.5, fontWeight: 700, background: st.bg, color: st.color, flexShrink: 0,
                                        }}>{st.label}</span>
                                    </span>
                                    <span style={{ fontSize: 11.5, color: T.muted, marginTop: 3, fontWeight: 600 }}>{cfg.label} · {c.caseId}</span>
                                    {lastLog && (
                                        <span style={{ fontSize: 12, color: SC.muted, marginTop: 7, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            <b>{lastLog.isStudentResponse ? 'Bạn' : lastLog.createdBy}:</b> {stripHtml(lastLog.note)}
                                        </span>
                                    )}
                                    <span style={{ fontSize: 10.5, color: T.muted, marginTop: 5, fontWeight: 600 }}>{fromNow(c.updatedAt)}</span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
