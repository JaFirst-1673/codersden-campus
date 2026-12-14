import { CaseStatusBadge } from '../components/common/CaseWorkspace';
import ContentArt from '../components/common/ContentArt';
import ContentEmpty from '../components/common/ContentEmpty';
/* ─────────────────────────────────────────────────────────────────────────────
   File: src/pages/CaseListPage.js
   Route: /interventions
   "Student Care" — bảng tổng hợp kiểu Odoo Claims: TẤT CẢ case can thiệp
   (giáo viên tạo) + yêu cầu hỗ trợ (học sinh tự gửi) gộp chung 1 bảng, lọc
   được theo học sinh/lớp/loại/trạng thái. Đây là màn hình CHÍNH — không còn
   phải chọn học sinh trước rồi mới thấy case như bản cũ.
────────────────────────────────────────────────────────────────────────────── */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Spin, Tooltip, Select } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import {
    PlusOutlined, FireOutlined, ReloadOutlined, ArrowDownOutlined, CloseCircleOutlined,
} from '@ant-design/icons';
import {
  SearchOutlined, WarningOutlined, UserOutlined, TeamOutlined, CalendarOutlined, TrophyOutlined,
  FileTextOutlined, LineChartOutlined, CustomerServiceOutlined, ClockCircleOutlined,
} from '../theme/outlinedIcons';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useUrlState } from '../utils/useUrlState';
import {
    CASE_CONFIGS, STATUS, fmt, fromNow, isStale, STALE_DAYS, normalizeStatus, isClosedStatus,
} from '../config/caseConfig';
import { SC_THEME_CSS, SC } from '../config/studentCareTheme';

// ─────────────────────────────────────────────────────────────────────────────
// Design tokens
// ─────────────────────────────────────────────────────────────────────────────


// Đồng bộ nhãn/màu với RiskAnalysisPage — để "ảnh chụp nhanh" lý do cảnh báo
// mang qua URL hiển thị đúng ý nghĩa như bên trang Phân tích Học sinh Nguy cơ.
const RISK_META  = {
    high:   { label: 'Nguy cơ CAO', color: '#ef4444', bg: '#fee2e2' },
    medium: { label: 'Cần chú ý',   color: '#f59e0b', bg: '#fef3c7' },
    low:    { label: 'Ổn định',      color: '#10b981', bg: '#d1fae5' },
};
const PCAP_META   = {
    active:   { label: 'Đang luyện',    color: '#10b981' },
    inactive: { label: 'Ngừng luyện',   color: '#ef4444' },
    none:     { label: 'Chưa tham gia', color: '#94a3b8' },
};
const TREND_META  = {
    falling:   { label: 'Đang tụt',  color: '#dc2626' },
    stable:    { label: 'Ổn định',   color: '#64748b' },
    improving: { label: 'Cải thiện', color: '#16a34a' },
};

const searchKey = value => String(value ?? '').normalize('NFC').toLocaleLowerCase('vi');

export default function CaseListPage() {
    const { hasRole } = useAuth();
    if (!hasRole(['admin', 'coordinator', 'teacher'])) return <Navigate to="/" replace />;
    return <CaseListPageContent />;
}

function CaseListPageContent() {
    const { hasRole, allUsers, allClasses, userData } = useAuth();
    const navigate = useNavigate();
    const myUid = userData?.auth?.uid;



    // ── Realtime: toàn bộ case (giáo viên tạo + học sinh gửi)
    const [cases, setCases] = useState([]);
    const [loading, setLoading] = useState(true);

    const admin = hasRole('admin');
    const assignedScope = JSON.stringify((allClasses || []).filter(room =>
        myUid && (room.teacherId === myUid || room.teacherIds?.includes(myUid))).map(room => room.key));
    useEffect(() => {
        const done = rows => {
            setCases(rows.sort((a, b) => new Date(b.createdAt?.toDate?.() ?? b.createdAt) - new Date(a.createdAt?.toDate?.() ?? a.createdAt)));
            setLoading(false);
        };
        const fail = error => { console.error(error); done([]); };
        if (!admin) return subscribeIn('risk_cases', 'classId', JSON.parse(assignedScope), done, fail, 1);
        const q = query(collection(db, 'risk_cases'), orderBy('createdAt', 'desc'));
        return onSnapshot(q, snap => done(snap.docs.map(d => ({ key: d.id, ...d.data() }))), fail);
    }, [admin, assignedScope]);

    // ── Filters — lưu vào URL để F5/copy link vẫn giữ đúng bộ lọc đang xem
    const [searchParams, setSearchParamsRaw] = useSearchParams();
    const search = searchParams.get('q') ?? '';
    const [searchText, setSearchText] = useState(search);
    const [composing, setComposing] = useState(false);
    const savedSearch = useRef(null);
    const [statusFilter,  setStatusFilter]  = useUrlState('status', 'all');
    const [typeFilter,    setTypeFilter]    = useUrlState('type', 'all');
    const [classFilter,   setClassFilter]   = useUrlState('classId', 'all');
    const [ownerFilter,   setOwnerFilter]   = useUrlState('owner', 'all'); // all | mine | unassigned | student
    const [studentIdFilter] = useUrlState('studentId', null); // đến từ RiskAnalysisPage (link "Student Care" theo 1 HS cụ thể)

    // "Ảnh chụp nhanh" lý do cảnh báo — chỉ có khi đến từ RiskAnalysisPage, giúp
    // không mất ngữ cảnh (điểm danh/điểm TB/nộp bài/PCAP/xu hướng) khi mở case.
    const [riskSnap]   = useUrlState('risk', null);
    const [attSnap]     = useUrlState('att', null);
    const [scoreSnap] = useUrlState('score', null);
    const [subSnap]     = useUrlState('sub', null);
    const [pcapSnap]   = useUrlState('pcap', null);
    const [trendSnap] = useUrlState('trend', null);
    const hasRiskSnap = !!(studentIdFilter && riskSnap);

    useEffect(() => {
        if (savedSearch.current !== search) setSearchText(search);
        savedSearch.current = null;
    }, [search]);

    useEffect(() => {
        if (composing || searchText === search) return;
        const timer = setTimeout(() => {
            savedSearch.current = searchText;
            const next = new URLSearchParams(searchParams);
            if (searchText) next.set('q', searchText);
            else next.delete('q');
            setSearchParamsRaw(next, { replace: true });
        }, 200);
        return () => clearTimeout(timer);
    }, [composing, searchText, search, searchParams, setSearchParamsRaw]);

    // Nhiều key URL cùng lúc phải gộp thành 1 lệnh setSearchParams duy nhất —
    // gọi nhiều useUrlState setter liên tiếp sẽ bị lệnh sau ghi đè mất lệnh
    // trước (mỗi lệnh tính trên URL cũ, chưa kịp thấy thay đổi của lệnh trước).
    const clearStudentFilter = () => {
        setSearchParamsRaw(prev => {
            const next = new URLSearchParams(prev);
            ['studentId', 'risk', 'att', 'score', 'sub', 'pcap', 'trend'].forEach(k => next.delete(k));
            return next;
        });
    };

    const clearAllFilters = () => {
        setSearchText('');
        setComposing(false);
        setSearchParamsRaw(prev => {
            const next = new URLSearchParams(prev);
            ['q', 'status', 'type', 'classId', 'owner'].forEach(k => next.delete(k));
            return next;
        });
    };

    const userMap  = useMemo(() => new Map((allUsers || []).map(u => [u.key, u])), [allUsers]);

    // ── Ghép thêm thông tin hiển thị (tên HS, lớp, chủ đề) cho từng case
    const enriched = useMemo(() => cases.map(c => {
        const cfg = CASE_CONFIGS[c.caseType] || CASE_CONFIGS.other;
        const student = userMap.get(c.studentId);
        const topic = c.caseType === 'student_request'
            ? (c.caseData?.topic || cfg.label)
            : (c.caseData?.topic || c.caseData?.subject || cfg.label);
        return {
            ...c, cfg, topic,
            status: normalizeStatus(c.status),
            studentName: c.studentName || student?.displayName || '—',
            className: c.className || (student ? (allClasses || []).filter(cl => cl.studentIds?.includes(c.studentId)).map(cl => cl.className).join(', ') : '—'),
        };
    }), [cases, userMap, allClasses]);

    const filtered = useMemo(() => {
        let list = enriched;
        if (studentIdFilter)               list = list.filter(c => c.studentId === studentIdFilter);
        if (statusFilter === 'stale')      list = list.filter(isStale);
        else if (statusFilter !== 'all')   list = list.filter(c => c.status === statusFilter);
        if (typeFilter !== 'all')          list = list.filter(c => c.caseType === typeFilter);
        if (classFilter !== 'all')         list = list.filter(c => (allClasses || []).find(cl => cl.key === classFilter)?.studentIds?.includes(c.studentId));
        if (ownerFilter === 'mine')        list = list.filter(c => c.responsibleId === myUid || (!c.responsibleId && c.createdBy === myUid));
        if (ownerFilter === 'unassigned')  list = list.filter(c => !c.responsibleId && c.caseType === 'student_request');
        if (ownerFilter === 'student')     list = list.filter(c => c.caseType === 'student_request');
        if (search.trim()) {
            const q = searchKey(search.trim());
            list = list.filter(c => [c.studentName, c.caseId, c.className, c.topic]
                .some(value => searchKey(value).includes(q)));
        }
        return list;
    }, [enriched, statusFilter, typeFilter, classFilter, ownerFilter, search, allClasses, myUid, studentIdFilter]);

    const studentIdFilterName = studentIdFilter ? (userMap.get(studentIdFilter)?.displayName || studentIdFilter) : null;
    const hasFilters = Boolean(searchText || statusFilter !== 'all' || typeFilter !== 'all' || classFilter !== 'all' || ownerFilter !== 'all');

    const stats = useMemo(() => ({
        total: cases.length,
        open: cases.filter(c => !isClosedStatus(normalizeStatus(c.status))).length,
        stale: enriched.filter(isStale).length,
        pendingRequests: cases.filter(c => c.caseType === 'student_request' && !c.responsibleId && !isClosedStatus(normalizeStatus(c.status))).length,
    }), [cases, enriched]);

    return (
        <div className="sc-wrapper cd-case-list-page" style={{ padding: '22px 28px 40px', width: '100%', boxSizing: 'border-box', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
            <style dangerouslySetInnerHTML={{ __html: SC_THEME_CSS }} />

            {/* Header */}
            <div className="cd-page-toolbar" style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20, flexWrap: 'wrap' }}>
                <div className="cd-replaced-heading" style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', width: 46, height: 46, borderRadius: 10, background: 'linear-gradient(135deg, #7c3aed, #d946ef)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                    <WarningOutlined style={{ color: "var(--page-ink, #1e293b)", fontSize: 19 }} />
                </div>
                <div className="cd-replaced-heading" style={{ flex: 1, minWidth: 200 }}>
                    <div className="sc-gradient-text" style={{ fontWeight: 700, fontSize: 26, letterSpacing: -0.5, lineHeight: 1.2 }}>Student Care</div>
                    <div style={{ fontSize: 13, color: SC.muted, fontWeight: 600 }}>Hỗ trợ &amp; can thiệp học sinh — theo dõi toàn bộ case trong 1 nơi</div>
                </div>
                <button
                    className="sc-btn-glow"
                    onClick={() => navigate(studentIdFilter ? `/interventions/new?studentId=${encodeURIComponent(studentIdFilter)}` : '/interventions/new')}
                    style={{ padding: '12px 22px', borderRadius: 10, fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                    <PlusOutlined /> Tạo case mới
                </button>
            </div>

            {/* Stat cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 20 }}>
                <div className="sc-glass sc-card-hover" style={{ borderRadius: 10, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <FileTextOutlined style={{ fontSize: 18, color: '#475569' }} />
                    </div>
                    <div>
                        <div style={{ fontSize: 22, fontWeight: 700, color: SC.text, lineHeight: 1.1 }}>{stats.total}</div>
                        <div style={{ fontSize: 11.5, color: SC.muted, fontWeight: 700 }}>Tổng số case</div>
                    </div>
                </div>

                <div className="sc-glass sc-card-hover" style={{ borderRadius: 10, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <ClockCircleOutlined style={{ fontSize: 18, color: '#1d4ed8' }} />
                    </div>
                    <div>
                        <div style={{ fontSize: 22, fontWeight: 700, color: '#1d4ed8', lineHeight: 1.1 }}>{stats.open}</div>
                        <div style={{ fontSize: 11.5, color: '#1d4ed8', fontWeight: 700 }}>Đang mở</div>
                    </div>
                </div>

                <div className="sc-glass sc-card-hover" style={{ borderRadius: 10, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14, opacity: stats.stale > 0 ? 1 : 0.5 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <WarningOutlined className={stats.stale > 0 ? 'sc-pulse-dot' : ''} style={{ fontSize: 18, color: '#b91c1c' }} />
                    </div>
                    <div>
                        <div style={{ fontSize: 22, fontWeight: 700, color: '#b91c1c', lineHeight: 1.1 }}>{stats.stale}</div>
                        <div style={{ fontSize: 11.5, color: '#b91c1c', fontWeight: 700 }}>Quá hạn xử lý</div>
                    </div>
                </div>

                <div className="sc-glass sc-card-hover" style={{ borderRadius: 10, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 14, opacity: stats.pendingRequests > 0 ? 1 : 0.5 }}>
                    <div style={{ width: 42, height: 42, borderRadius: 10, background: '#f0fdfa', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <CustomerServiceOutlined style={{ fontSize: 18, color: '#0f766e' }} />
                    </div>
                    <div>
                        <div style={{ fontSize: 22, fontWeight: 700, color: '#0f766e', lineHeight: 1.1 }}>{stats.pendingRequests}</div>
                        <div style={{ fontSize: 11.5, color: '#0f766e', fontWeight: 700 }}>Yêu cầu HS chưa nhận</div>
                    </div>
                </div>
            </div>

            {/* Đang lọc theo 1 học sinh cụ thể (đến từ trang Phân tích Học sinh Nguy cơ) */}
            {studentIdFilter && !hasRiskSnap && (
                <div className="sc-glass" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, padding: '10px 16px', borderRadius: 10, fontSize: 12.5 }}>
                    <span style={{ color: SC.muted }}>Đang lọc theo học sinh:</span>
                    <b style={{ color: SC.text }}>{studentIdFilterName}</b>
                    <button onClick={clearStudentFilter} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: SC.primary, cursor: 'pointer', fontWeight: 700, fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><CloseCircleOutlined style={{ fontSize: 11 }} /> Bỏ lọc</button>
                </div>
            )}

            {/* Banner ngữ cảnh cảnh báo — mang nguyên lý do HS bị gắn cờ từ trang
                Phân tích Học sinh Nguy cơ sang đây, để không mất thông tin khi
                chuyển qua xem/tạo case xử lý. */}
            {hasRiskSnap && (
                <div className="sc-glass" style={{
                    display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap',
                    marginBottom: 16, padding: '14px 20px', borderRadius: 10,
                    borderLeft: `4px solid ${RISK_META[riskSnap]?.color || '#f59e0b'}`,
                }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <WarningOutlined style={{ color: RISK_META[riskSnap]?.color, fontSize: 15 }} />
                        <span style={{ fontSize: 13, color: SC.muted }}>Đang xem case của</span>
                        <b style={{ color: SC.text, fontSize: 13.5 }}>{studentIdFilterName}</b>
                        <span style={{
                            padding: '2px 10px', borderRadius: 16, fontSize: 11, fontWeight: 700,
                            background: RISK_META[riskSnap]?.bg, color: RISK_META[riskSnap]?.color,
                        }}>{RISK_META[riskSnap]?.label}</span>
                    </div>

                    <div style={{ width: 1, height: 18, background: RISK_META[riskSnap]?.color + '44' }} />

                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 12 }}>
                        {attSnap !== null && (
                            <Tooltip title="Tỷ lệ điểm danh"><span style={{ color: SC.muted, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}><CalendarOutlined /> {attSnap}%</span></Tooltip>
                        )}
                        {scoreSnap !== null && (
                            <Tooltip title="Điểm trung bình"><span style={{ color: SC.muted, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}><TrophyOutlined /> {scoreSnap} điểm</span></Tooltip>
                        )}
                        {subSnap !== null && (
                            <Tooltip title="Tỷ lệ nộp bài"><span style={{ color: SC.muted, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}><FileTextOutlined /> Nộp bài {subSnap}%</span></Tooltip>
                        )}
                        {pcapSnap && (
                            <Tooltip title="Trạng thái luyện PCAP"><span style={{ color: PCAP_META[pcapSnap]?.color, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 700 }}><FireOutlined /> {PCAP_META[pcapSnap]?.label}</span></Tooltip>
                        )}
                        {trendSnap && (
                            <Tooltip title="Xu hướng học tập gần đây"><span style={{ color: TREND_META[trendSnap]?.color, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 700 }}><ArrowDownOutlined /> {TREND_META[trendSnap]?.label}</span></Tooltip>
                        )}
                    </div>

                    <div style={{ marginLeft: 'auto', display: 'flex', gap: 14, alignItems: 'center' }}>
                        <button onClick={() => navigate('/risk-analysis')} style={{ background: 'none', border: 'none', color: SC.primary, cursor: 'pointer', fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4 }}>
                            <LineChartOutlined /> Về bảng Phân tích Nguy cơ
                        </button>
                        <button onClick={clearStudentFilter} style={{ background: 'none', border: 'none', color: SC.muted, cursor: 'pointer', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><CloseCircleOutlined style={{ fontSize: 11 }} /> Bỏ lọc</button>
                    </div>
                </div>
            )}

            {/* Filters bar */}
            <div className="cd-control-panel sc-glass" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '14px 16px', borderRadius: 10, marginBottom: 18 }}>
                <h2 className="cd-content-heading cd-admin-section-heading cd-admin-filter-title"><ContentArt name="care" /> Tìm hồ sơ hỗ trợ</h2>
                <div className="cd-case-search-field">
                    <SearchOutlined aria-hidden="true" />
                    <input
                        type="text"
                        aria-label="Tìm học viên, mã hồ sơ, lớp hoặc chủ đề" placeholder="Tìm học viên, mã hồ sơ, lớp, chủ đề..."
                        value={searchText} onChange={event => setSearchText(event.currentTarget.value)}
                        onCompositionStart={() => setComposing(true)}
                        onCompositionEnd={event => {
                            setSearchText(event.currentTarget.value);
                            setComposing(false);
                        }}
                    />
                </div>

                <Select aria-label="Trạng thái hồ sơ" value={statusFilter} onChange={setStatusFilter} style={{ minWidth: 168 }} popupMatchSelectWidth={false} className="sc-select"
                    options={[
                        { value: 'all', label: 'Tất cả trạng thái' },
                        ...Object.entries(STATUS).map(([k, v]) => ({ value: k, label: <span><span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: v.dot, marginRight: 6 }} />{v.label}</span> })),
                        { value: 'stale', label: <span style={{ color: '#b91c1c' }}><WarningOutlined style={{ marginRight: 5 }} />Quá hạn ({STALE_DAYS}+ ngày)</span> },
                    ]}
                />

                <Select aria-label="Loại hồ sơ" value={typeFilter} onChange={setTypeFilter} style={{ minWidth: 190 }} popupMatchSelectWidth={false} className="sc-select"
                    options={[
                        { value: 'all', label: 'Tất cả loại case' },
                        ...Object.entries(CASE_CONFIGS).map(([k, v]) => ({
                            value: k, label: <span><v.icon style={{ marginRight: 6, color: v.color }} />{v.label}</span>,
                        })),
                    ]}
                />

                <Select aria-label="Lớp học" value={classFilter} onChange={setClassFilter} style={{ minWidth: 160 }} popupMatchSelectWidth={false} className="sc-select"
                    options={[
                        { value: 'all', label: 'Tất cả lớp' },
                        ...(allClasses || []).slice().sort((a, b) => (a.className || '').localeCompare(b.className || '')).map(c => ({ value: c.key, label: c.className })),
                    ]}
                />

                <Select aria-label="Nguồn hoặc người phụ trách" value={ownerFilter} onChange={setOwnerFilter} style={{ minWidth: 190 }} popupMatchSelectWidth={false} className="sc-select"
                    options={[
                        { value: 'all', label: 'Tất cả nguồn' },
                        { value: 'mine', label: <span><UserOutlined style={{ marginRight: 6 }} />Tôi phụ trách</span> },
                        { value: 'unassigned', label: <span><CustomerServiceOutlined style={{ marginRight: 6, color: '#0f766e' }} />HS gửi — chưa nhận</span> },
                        { value: 'student', label: <span><CustomerServiceOutlined style={{ marginRight: 6 }} />HS tự gửi (tất cả)</span> },
                    ]}
                />

                <button type="button" className="cd-case-clear-filters" disabled={!hasFilters} onClick={clearAllFilters}>
                    <ReloadOutlined aria-hidden="true" /> Xóa lọc
                </button>

                <span className="cd-case-result-count">
                    <span aria-hidden="true">{cases.length} / {cases.length} hồ sơ</span>
                    <span aria-live="polite">{filtered.length} / {cases.length} hồ sơ</span>
                </span>
            </div>

            {/* Table */}
            <div className="cd-information-panel sc-glass sc-scrollbar" style={{ borderRadius: 10, overflow: 'hidden' }}>
                <div className="cd-case-grid cd-case-columns" aria-hidden="true" style={{
                    background: 'linear-gradient(180deg, rgba(124,58,237,0.05), rgba(124,58,237,0.02))', borderBottom: `1px solid ${SC.border}`,
                    padding: '13px 20px', fontSize: 11, fontWeight: 700, color: SC.muted, textTransform: 'uppercase', letterSpacing: 0.6,
                }}>
                    <div>Mã hồ sơ</div>
                    <div>Học sinh</div>
                    <div>Lớp</div>
                    <div>Chủ đề / Loại</div>
                    <div>Ngày tạo</div>
                    <div>Phụ trách</div>
                    <div>Trạng thái</div>
                </div>

                {loading ? (
                    <div style={{ padding: 70, textAlign: 'center' }}><Spin size="large" /></div>
                ) : filtered.length === 0 ? (
                    <div style={{ padding: 60 }}><ContentEmpty description="Không có hồ sơ nào khớp bộ lọc" /></div>
                ) : filtered.map(c => {
                    const stale = isStale(c);
                    const responsible = c.responsibleId ? userMap.get(c.responsibleId) : null;
                    const responsibleName = responsible?.displayName || c.responsibleName;
                    const st = STATUS[c.status] || STATUS.new_request;
                    return (
                        <Link key={c.key} to={`/interventions/${c.key}`}
                            className="sc-row cd-case-grid cd-case-link"
                            style={{
                                padding: '14px 20px', borderBottom: `1px solid #f4f2fb`, cursor: 'pointer',
                                alignItems: 'center', fontSize: 13,
                                background: stale ? 'rgba(254,242,242,0.5)' : 'transparent',
                                borderLeft: `3px solid ${stale ? '#ef4444' : st.dot}55`,
                            }}
                        >
                            <div style={{ fontFamily: "var(--ui-font, Inter, sans-serif)", fontSize: 11.5, color: SC.muted, display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}>
                                {stale && <Tooltip title={`Chưa cập nhật quá ${STALE_DAYS} ngày`}><WarningOutlined style={{ color: '#dc2626', fontSize: 12 }} /></Tooltip>}
                                {c.caseId}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                                <Avatar size={32} src={userMap.get(c.studentId)?.photoURL} style={{ background: 'linear-gradient(135deg,#ddd6fe,#c4b5fd)', color: '#5b21b6', fontSize: 12, fontWeight: 700, flexShrink: 0, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}>
                                    {c.studentName?.[0]}
                                </Avatar>
                                <span style={{ fontWeight: 700, color: SC.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13.5 }}>{c.studentName}</span>
                            </div>

                            <div style={{ minWidth: 0 }}>
                                {c.className && c.className !== '—' ? (
                                    <span style={{
                                        display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%',
                                        padding: '4px 12px', borderRadius: 16, background: '#f8fafc', border: `1px solid ${SC.border}`,
                                        fontSize: 12, color: SC.muted, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                    }}>
                                        <TeamOutlined style={{ fontSize: 11, color: SC.faint, flexShrink: 0 }} />
                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.className}</span>
                                    </span>
                                ) : <span style={{ color: SC.faint, fontSize: 12 }}>—</span>}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                                <div style={{ width: 32, height: 32, borderRadius: 10, background: c.cfg.bg, border: `1px solid ${c.cfg.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <c.cfg.icon style={{ fontSize: 15, color: c.cfg.color }} />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 700, color: SC.text, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.topic}</div>
                                    <div style={{ fontSize: 10.5, color: SC.faint, fontWeight: 700 }}>{c.cfg.label}</div>
                                </div>
                            </div>

                            <Tooltip title={fmt(c.createdAt)}>
                                <div className="cd-case-dated" style={{ color: SC.muted, fontSize: 12, fontWeight: 600 }}>{fromNow(c.createdAt)}</div>
                            </Tooltip>

                            <div className="cd-case-owner" style={{ fontSize: 12, minWidth: 0 }}>
                                {responsibleName
                                    ? (
                                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                                            <Avatar size={22} src={responsible?.photoURL} style={{ background: '#e0e7ff', color: '#4338ca', fontSize: 9, fontWeight: 700, flexShrink: 0 }}>{responsibleName[0]}</Avatar>
                                            <span style={{ color: SC.text, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{responsibleName}</span>
                                        </span>
                                    )
                                    : c.caseType === 'student_request'
                                        ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#0f766e', fontWeight: 700, background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 16, padding: '3px 10px', fontSize: 11 }}><CustomerServiceOutlined style={{ fontSize: 10 }} /> Chưa nhận</span>
                                        : <span style={{ color: SC.faint, fontWeight: 600 }}>{c.createdByName || '—'}</span>}
                            </div>

                            <div><CaseStatusBadge status={c.status} /></div>
                        </Link>
                    );
                })}
            </div>
        </div>
    );
}
