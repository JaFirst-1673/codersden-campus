import { useSearchInput } from '../hooks/useSearchInput';
import { isClassClosed, isStudentEligible, isStudentExempt } from '../utils/studentPause';
import { EducationMailDialog } from '../components/EducationMail';
import '../styles/riskAnalysis.css';
import ContentEmpty from '../components/common/ContentEmpty';
import React, { useState, useEffect, useMemo } from 'react';
import { Alert, Input, Popover, Select, Table, Tooltip  } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import { ArrowRightOutlined, ControlOutlined, FolderOpenOutlined, MailOutlined } from '@ant-design/icons';
import { SearchOutlined } from '../theme/outlinedIcons';
import {
    collection, getDocs, query, where, onSnapshot,
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { getRoles } from '../utils/roles';
import { Link, Navigate, useNavigate } from 'react-router-dom';
// ─────────────────────────────────────────────────────────────────────────────
// Thresholds & meta
// ─────────────────────────────────────────────────────────────────────────────
const THRESHOLDS = {
    attendance:       70,
    avgScore:         5,
    submission:       70,
    pcapInactiveDays: 7,
};

const TREND_CFG = {
    recentWindowDays:    14,
    attendanceDropPct:   15,
    scoreDrop:           2,
    submissionDropPct:   20,
    minDataPointsForTrend: 2,
};

const STALE_THRESHOLD_DAYS = 7;

const RISK_META = {
    high:   'Nguy cơ cao',
    medium: 'Cần chú ý',
    low:    'Ổn định',
};

const PCAP_META = {
    active:   { label: 'Đang luyện',    color: '#166534', bg: '#d1fae5' },
    inactive: { label: 'Ngừng luyện',   color: '#991b1b', bg: '#fee2e2' },
    none:     { label: 'Chưa tham gia', color: '#475569', bg: '#f1f5f9' },
};

const TREND_META = {
    falling:  { label: 'Đang giảm',  color: '#dc2626', bg: '#fef2f2' },
    stable:   { label: 'Ổn định',   color: '#64748b', bg: '#f1f5f9' },
    improving:{ label: 'Cải thiện', color: '#16a34a', bg: '#f0fdf4' },
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const computeStreak = (dates) => {
    if (!dates?.length) return 0;
    const set = new Set(dates);
    const oneDay = 86400000;
    let d = new Date(); d.setHours(0, 0, 0, 0);
    if (!set.has(d.toISOString().slice(0, 10)))
        d = new Date(d.getTime() - oneDay);
    let streak = 0;
    while (set.has(d.toISOString().slice(0, 10))) {
        streak++;
        d = new Date(d.getTime() - oneDay);
    }
    return streak;
};

const getLastActivityDate = (dates) => {
    if (!dates?.length) return null;
    return new Date([...dates].sort().reverse()[0]);
};

const getInactiveDays = (dates) => {
    const last = getLastActivityDate(dates);
    if (!last) return null;
    return Math.floor((new Date() - last) / 86400000);
};

const detectTrend = (recent, prev, metric, cfg) => {
    if ((recent?.length || 0) < cfg.minDataPointsForTrend) return null;
    if ((prev?.length || 0) < cfg.minDataPointsForTrend) return null;
    const rAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
    const pAvg = prev.reduce((a, b) => a + b, 0) / prev.length;
    if (metric === 'attendance' || metric === 'submission') {
        const drop = pAvg - rAvg;
        if (drop > cfg.attendanceDropPct) return 'falling';
        if (drop < -cfg.attendanceDropPct) return 'improving';
        return 'stable';
    }
    if (metric === 'score') {
        const drop = pAvg - rAvg;
        if (drop > cfg.scoreDrop) return 'falling';
        if (drop < -cfg.scoreDrop) return 'improving';
        return 'stable';
    }
    return 'stable';
};

// ─────────────────────────────────────────────────────────────────────────────
// Component
// ─────────────────────────────────────────────────────────────────────────────
const filterOptions = (label, meta) => [
    { value: 'all', label },
    ...Object.entries(meta).map(([value, item]) => ({ value, label: item.label })),
];

const metric = (value, unit, warning) => value == null ? <span className="ra-muted">—</span>
    : <strong className={warning ? 'ra-metric ra-metric--warning' : 'ra-metric'}>{value}{unit}</strong>;

function RiskAnalysisPage() {
    const { hasRole } = useAuth();
    if (!hasRole('admin')) return <Navigate to="/" replace />;
    return <RiskAnalysisPageContent />;
}

function RiskAnalysisPageContent() {
    const { allUsers, allClasses, loading: authLoading } = useAuth();
    const navigate = useNavigate();

    const [lessons,       setLessons]       = useState([]);
    const [assignments,   setAssignments]   = useState([]);
    const [submissions,   setSubmissions]   = useState([]);
    const [pcapProgress,  setPcapProgress]  = useState({});
    const [interventions, setInterventions] = useState({});
    const [loading,       setLoading]       = useState(true);

    const [loadError, setLoadError] = useState(false);
    const [mailStudent, setMailStudent] = useState(null);

    // Filters
    const [classFilter,  setClassFilter]  = useState('all');
    const [riskFilter,   setRiskFilter]   = useState('all');
    const [pcapFilter,   setPcapFilter]   = useState('all');
    const [trendFilter,  setTrendFilter]  = useState('all');
    const [caseFilter,   setCaseFilter]   = useState('all');
    const { query: searchText, inputProps: searchInput } = useSearchInput();



    // ── Fetch static data
    useEffect(() => {
        const fetchAll = async () => {
            setLoading(true);
            try {
                const [lSnap, aSnap, sSnap, pSnap] = await Promise.all([
                    getDocs(collection(db, 'lessons')),
                    getDocs(collection(db, 'assignments')),
                    getDocs(collection(db, 'submissions')),
                    getDocs(collection(db, 'pcap_progress')),
                ]);
                setLessons(lSnap.docs.map(d => ({ key: d.id, ...d.data() })));
                setAssignments(aSnap.docs.map(d => ({ key: d.id, ...d.data() })));
                setSubmissions(sSnap.docs.map(d => ({ key: d.id, ...d.data() })));
                const map = {};
                pSnap.docs.forEach(d => { map[d.id] = d.data(); });
                setPcapProgress(map);
            } catch (e) { console.error(e); setLoadError(true); }
            finally { setLoading(false); }
        };
        fetchAll();
    }, []);

    // ── Realtime interventions
    useEffect(() => {
        const q = query(
            collection(db, 'risk_cases'),
            where('status', 'in', ['new_request', 'open', 'in_progress'])
        );
        const unsub = onSnapshot(q, snap => {
            const byStudent = {};
            snap.docs.forEach(d => {
                const { studentId, updatedAt, createdAt } = d.data();
                if (!byStudent[studentId]) byStudent[studentId] = { openCount: 0, staleCount: 0 };
                byStudent[studentId].openCount++;
                const ts = updatedAt?.toDate?.() || createdAt?.toDate?.() || new Date();
                if ((new Date() - ts) / 86400000 > STALE_THRESHOLD_DAYS)
                    byStudent[studentId].staleCount++;
            });
            setInterventions(byStudent);
        }, () => setLoadError(true));
        return () => unsub();
    }, []);

    // ── Compute risk data
    const studentRiskData = useMemo(() => {
        if (!allUsers || !allClasses) return [];
        const students = allUsers.filter(u => getRoles(u).includes('student'));
        const now = new Date();
        const recentStart  = new Date(now.getTime() - TREND_CFG.recentWindowDays * 86400000);
        const compareEnd   = new Date(now.getTime() - TREND_CFG.recentWindowDays * 86400000);
        const compareStart = new Date(compareEnd.getTime() - TREND_CFG.recentWindowDays * 86400000);

        return students.map(s => {
            const myClasses  = allClasses.filter(c => c.studentIds?.includes(s.key));
            const classNames = myClasses.map(c => c.className).join(', ') || '—';
            const myClassIds = myClasses.map(c => c.key);
            const activeClasses = new Map(myClasses
                .filter(c => !isClassClosed(c) && isStudentEligible(c, s.key, { date: now }))
                .map(c => [c.key, c]));

            // Attendance & scores
            const myLessons = lessons.filter(l => activeClasses.has(l.classId) && !isStudentExempt(activeClasses.get(l.classId), s.key, l));
            const attendanceLessons = myLessons.filter(lesson => activeClasses.get(lesson.classId)?.attendanceRequired !== false);
            const present     = attendanceLessons.filter(l => ['present', 'late'].includes(l.studentAttendance?.[s.key])).length;
            const absent      = attendanceLessons.filter(l => l.studentAttendance?.[s.key] === 'absent').length;
            const totalMarked = present + absent;
            const attendanceRate = totalMarked > 0 ? Math.round((present / totalMarked) * 100) : null;
            const scores     = myLessons.map(l => l.studentScores?.[s.key]).filter(v => typeof v === 'number' && !isNaN(v));
            const avgScore   = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null;

            // Trends
            const recentLessons  = myLessons.filter(l => new Date(l.date || l.createdAt) >= recentStart);
            const compareLessons = myLessons.filter(l => { const d = new Date(l.date || l.createdAt); return d >= compareStart && d < compareEnd; });

            const toAtt  = l => activeClasses.get(l.classId)?.attendanceRequired === false ? null : ['present', 'late'].includes(l.studentAttendance?.[s.key]) ? 100 : l.studentAttendance?.[s.key] === 'absent' ? 0 : null;
            const recentAtt  = recentLessons.map(toAtt).filter(v => v !== null);
            const compareAtt = compareLessons.map(toAtt).filter(v => v !== null);
            const attendanceTrend = detectTrend(recentAtt, compareAtt, 'attendance', TREND_CFG);

            const toScore    = l => l.studentScores?.[s.key];
            const recentSc   = recentLessons.map(toScore).filter(v => typeof v === 'number' && !isNaN(v));
            const compareSc  = compareLessons.map(toScore).filter(v => typeof v === 'number' && !isNaN(v));
            const scoreTrend = detectTrend(recentSc, compareSc, 'score', TREND_CFG);

            // Submissions
            const myAssignments  = assignments.filter(a => activeClasses.has(a.classId) && a.dueDate
                && !isStudentExempt(activeClasses.get(a.classId), s.key, a, 'assignment'));
            const pastDue        = myAssignments.filter(a => new Date(a.dueDate?.toMillis?.() ?? a.dueDate) < now);
            const submittedIds   = new Set(submissions.filter(sub => sub.studentId === s.key
                && (['submitted', 'graded'].includes(sub.status) || (!sub.status && Boolean(sub.submittedAt || sub.submissionDate))))
                .map(sub => sub.assignmentId));
            const submittedCount = pastDue.filter(a => submittedIds.has(a.key)).length;
            const submissionRate = pastDue.length > 0 ? Math.round((submittedCount / pastDue.length) * 100) : null;

            const recentAsm   = myAssignments.filter(a => new Date(a.dueDate?.toMillis?.() ?? a.dueDate) >= recentStart);
            const compareAsm  = myAssignments.filter(a => { const d = new Date(a.dueDate?.toMillis?.() ?? a.dueDate); return d >= compareStart && d < compareEnd; });
            const recentSubR  = recentAsm.filter(a => new Date(a.dueDate?.toMillis?.() ?? a.dueDate) < now).map(a => submittedIds.has(a.key) ? 100 : 0);
            const compareSubR = compareAsm.filter(a => new Date(a.dueDate?.toMillis?.() ?? a.dueDate) < compareEnd).map(a => submittedIds.has(a.key) ? 100 : 0);
            const submissionTrend = detectTrend(recentSubR, compareSubR, 'submission', TREND_CFG);

            const trends    = [attendanceTrend, scoreTrend, submissionTrend].filter(Boolean);
            const isFalling = trends.some(t => t === 'falling');
            const worstTrend = isFalling ? 'falling' : trends.some(t => t === 'improving') ? 'improving' : 'stable';

            // PCAP
            const pcapData    = pcapProgress[s.key];
            const pcapDates   = pcapData?.activity?.dates || [];
            const streak      = computeStreak(pcapDates);
            const inactiveDays = getInactiveDays(pcapDates);
            const hasPcapData = pcapDates.length > 0;
            let pcapStatus    = 'none';
            if (hasPcapData)
                pcapStatus = (inactiveDays === null || inactiveDays <= THRESHOLDS.pcapInactiveDays) ? 'active' : 'inactive';

            // Risk level
            let riskFactors = 0;
            if (attendanceRate !== null && attendanceRate < THRESHOLDS.attendance) riskFactors++;
            if (avgScore !== null && avgScore <= THRESHOLDS.avgScore) riskFactors++;
            if (submissionRate !== null && submissionRate < THRESHOLDS.submission) riskFactors++;
            if (pcapStatus === 'inactive' && activeClasses.size) riskFactors++;
            const riskLevel = riskFactors >= 2 ? 'high' : riskFactors === 1 ? 'medium' : 'low';

            const itv         = interventions[s.key] || {};
            const hasOpenCases  = (itv.openCount || 0) > 0;
            const hasStaleCases = (itv.staleCount || 0) > 0;

            return {
                key: s.key, studentId: s.key,
                displayName: s.displayName || s.name || 'Học viên', photoURL: s.photoURL,
                classNames, classIds: myClassIds,
                attendanceRate, avgScore, submissionRate,
                riskFactors, riskLevel,
                pcapStatus, streak, inactiveDays, hasPcapData,
                isFalling, worstTrend, attendanceTrend, scoreTrend, submissionTrend,
                hasOpenCases, hasStaleCases, openCaseCount: itv.openCount || 0,
                hasData: totalMarked > 0 || scores.length > 0 || pastDue.length > 0 || hasPcapData,
            };
        }).filter(s => s.hasData);
    }, [allUsers, allClasses, lessons, assignments, submissions, pcapProgress, interventions]);

    // ── Filters
    const filteredData = useMemo(() => {
        let r = studentRiskData;
        if (classFilter !== 'all')    r = r.filter(s => s.classIds.includes(classFilter));
        if (riskFilter !== 'all')     r = r.filter(s => s.riskLevel === riskFilter);
        if (pcapFilter !== 'all')     r = r.filter(s => s.pcapStatus === pcapFilter);
        if (trendFilter !== 'all')    r = r.filter(s => s.worstTrend === trendFilter);
        if (caseFilter === 'has_open')  r = r.filter(s => s.hasOpenCases);
        if (caseFilter === 'has_stale') r = r.filter(s => s.hasStaleCases);
        if (caseFilter === 'no_case')   r = r.filter(s => !s.hasOpenCases);
        if (searchText) r = r.filter(s => s.displayName?.toLowerCase().includes(searchText.toLowerCase()));
        return [...r].sort((a, b) => {
            if (b.riskFactors !== a.riskFactors) return b.riskFactors - a.riskFactors;
            if (b.isFalling !== a.isFalling) return b.isFalling ? 1 : -1;
            if (b.hasStaleCases !== a.hasStaleCases) return b.hasStaleCases ? 1 : -1;
            return 0;
        });
    }, [studentRiskData, classFilter, riskFilter, pcapFilter, trendFilter, caseFilter, searchText]);

    const summary = useMemo(() => ({
        high:       studentRiskData.filter(s => s.riskLevel === 'high').length,
        medium:     studentRiskData.filter(s => s.riskLevel === 'medium').length,
        low:        studentRiskData.filter(s => s.riskLevel === 'low').length,
        falling:    studentRiskData.filter(s => s.isFalling).length,
        staleCases: studentRiskData.filter(s => s.hasStaleCases).length,
        total:      studentRiskData.length,
    }), [studentRiskData]);

    // ── Navigate to interventions page — mở bảng Student Care, lọc sẵn theo học sinh này,
    // mang theo "ảnh chụp nhanh" lý do cảnh báo (điểm danh, điểm TB, nộp bài, PCAP, xu hướng)
    // để không bị mất ngữ cảnh khi chuyển sang bảng case.
    const goIntervention = (r) => {
        const params = new URLSearchParams({
            studentId: r.key,
            risk: r.riskLevel,
        });
        if (r.attendanceRate !== null)  params.set('att', r.attendanceRate);
        if (r.avgScore !== null)        params.set('score', r.avgScore);
        if (r.submissionRate !== null)  params.set('sub', r.submissionRate);
        if (r.pcapStatus)               params.set('pcap', r.pcapStatus);
        if (r.worstTrend)               params.set('trend', r.worstTrend);
        navigate(`/interventions?${params.toString()}`);
    };

    const riskTabs = [
        ['all', 'Tất cả', summary.total],
        ...Object.entries(RISK_META).map(([key, label]) => [key, label, summary[key]]),
    ];
    const advancedCount = [pcapFilter, trendFilter, caseFilter].filter(value => value !== 'all').length;
    const clearAdvanced = () => {
        setPcapFilter('all');
        setTrendFilter('all');
        setCaseFilter('all');
    };

    const columns = [
        { title: 'Học viên', key: 'student', width: '25%', render: (_, student) => (
            <div className="ra-student">
                <Avatar src={student.photoURL} size={30}>{student.displayName[0]}</Avatar>
                <div><strong>{student.displayName}</strong><small>{student.classNames}</small></div>
            </div>
        ) },
        { title: 'Mức độ', key: 'risk', width: '14%', render: (_, student) => (
            <span className="ra-status" data-level={student.riskLevel}>
                {RISK_META[student.riskLevel]}
            </span>
        ) },
        { title: 'Chuyên cần', key: 'attendance', width: '10%', align: 'right',
            render: (_, student) => metric(student.attendanceRate, '%', student.attendanceRate < THRESHOLDS.attendance) },
        { title: 'Điểm TB', key: 'score', width: '9%', align: 'right',
            render: (_, student) => metric(student.avgScore == null ? null : Number(student.avgScore.toFixed(1)), '/10', student.avgScore <= THRESHOLDS.avgScore) },
        { title: 'Nộp bài', key: 'submission', width: '9%', align: 'right',
            render: (_, student) => metric(student.submissionRate, '%', student.submissionRate < THRESHOLDS.submission) },
        { title: 'PCAP / Xu hướng', key: 'signals', width: '13%', render: (_, student) => (
            <div className="ra-signals">
                <span className={student.pcapStatus === 'inactive' ? 'ra-signal-alert' : ''}>{PCAP_META[student.pcapStatus].label}</span>
                {student.worstTrend !== 'stable' && <small style={{ color: TREND_META[student.worstTrend].color }}>
                    {TREND_META[student.worstTrend].label}
                </small>}
            </div>
        ) },
        { title: 'Thao tác', key: 'actions', className: 'ra-action-column', width: '20%', align: 'right', render: (_, student) => (
            <div className="ra-actions">
                <Tooltip title={student.hasStaleCases ? 'Hồ sơ hơn 7 ngày chưa cập nhật' : 'Mở hồ sơ hỗ trợ'}>
                    <button type="button" className="ra-row-action ra-row-action--case" onClick={() => goIntervention(student)}
                        aria-label={`Hồ sơ hỗ trợ của ${student.displayName}${student.openCaseCount ? `, ${student.openCaseCount} hồ sơ đang mở` : ''}${student.hasStaleCases ? ', hơn 7 ngày chưa cập nhật' : ''}`}>
                        <FolderOpenOutlined aria-hidden="true" />
                        <span>Hồ sơ</span>
                        <span className="ra-case-count" aria-hidden="true" data-stale={student.hasStaleCases}>
                            {student.openCaseCount > 0 ? student.openCaseCount : ''}
                        </span>
                    </button>
                </Tooltip>
                {student.riskFactors > 0 && <Tooltip title="Gửi email cảnh báo">
                    <button type="button" className="ra-row-action ra-row-action--mail" onClick={() => setMailStudent(student.key)}
                        aria-label={`Gửi email cảnh báo cho ${student.displayName}`}>
                        <MailOutlined aria-hidden="true" /> Email
                    </button>
                </Tooltip>}
            </div>
        ) },
    ];

    const moreFilters = <div className="ra-advanced">
        <div className="ra-advanced-heading">
            <strong>Bộ lọc bổ sung</strong>
            {advancedCount > 0 && <button type="button" className="ra-text-button" onClick={clearAdvanced}>Xóa lọc</button>}
        </div>
        <div className="ra-advanced-label">Ôn luyện PCAP
            <Select aria-label="Tiến độ PCAP" value={pcapFilter} onChange={setPcapFilter} options={filterOptions('Tất cả PCAP', PCAP_META)} />
        </div>
        <div className="ra-advanced-label">Xu hướng học tập
            <Select aria-label="Xu hướng học tập" value={trendFilter} onChange={setTrendFilter} options={filterOptions('Tất cả xu hướng', {
                ...TREND_META, falling: { label: `Đang giảm (${summary.falling})` },
            })} />
        </div>
        <div className="ra-advanced-label">Hồ sơ hỗ trợ
            <Select aria-label="Hồ sơ hỗ trợ" value={caseFilter} onChange={setCaseFilter} options={filterOptions('Tất cả hồ sơ', {
                has_open: { label: 'Có hồ sơ đang mở' }, has_stale: { label: `Cần cập nhật (${summary.staleCases})` },
                no_case: { label: 'Chưa có hồ sơ đang mở' },
            })} />
        </div>
    </div>;

    return (
        <div className="ra-workspace">
            <header className="ra-heading">
                <h1>Học viên cần theo dõi</h1>
                <nav aria-label="Trang liên quan">
                    <Link to="/interventions">Hồ sơ hỗ trợ <ArrowRightOutlined aria-hidden="true" /></Link>
                    <Link to="/student-profile">Tổng kết học viên <ArrowRightOutlined aria-hidden="true" /></Link>
                </nav>
            </header>
            {loadError && <Alert showIcon type="warning" message="Không tải đủ dữ liệu theo dõi. Hãy tải lại trang để xem dữ liệu mới nhất." />}
            <section className="ra-directory cd-stable-search" aria-label="Danh sách theo dõi">
                <div className="ra-directory-head">
                    <div className="ra-summary" role="group" aria-label="Mức độ cần hỗ trợ">
                        {riskTabs.map(([key, label, count]) => <button type="button" key={key}
                            aria-pressed={riskFilter === key} onClick={() => setRiskFilter(key)}>
                            {label}<span>{count}</span>
                        </button>)}
                    </div>
                    <div className="ra-filters">
                        <Input aria-label="Tên học viên" placeholder="Tìm học viên" prefix={<SearchOutlined />}
                            {...searchInput} allowClear />
                        <Select aria-label="Lớp học" value={classFilter} onChange={setClassFilter} options={[
                            { value: 'all', label: 'Tất cả lớp' },
                            ...(allClasses || []).map(classroom => ({ value: classroom.key, label: classroom.className })),
                        ]} />
                        <Popover content={moreFilters} trigger="click" placement="bottomLeft">
                            <button type="button" className="ra-filter-button" data-active={advancedCount > 0}>
                                <ControlOutlined aria-hidden="true" /> Bộ lọc{advancedCount > 0 && <span>{advancedCount}</span>}
                            </button>
                        </Popover>
                        <span className="ra-result-count" role="status">{filteredData.length} học viên</span>
                    </div>
                </div>
                <Table className="ra-table" loading={loading || authLoading} dataSource={filteredData} columns={columns} rowKey="key"
                    locale={{ emptyText: <ContentEmpty description="Không có học viên phù hợp" /> }}
                    pagination={{ pageSize: 20, showSizeChanger: true, hideOnSinglePage: true }}
                    scroll={{ x: 900 }} size="small" />
            </section>
            {mailStudent && <EducationMailDialog kind="riskWarning" resourceId={mailStudent} initialStudentId={mailStudent}
                onClose={() => setMailStudent(null)} />}
        </div>
    );
}

export default RiskAnalysisPage;
