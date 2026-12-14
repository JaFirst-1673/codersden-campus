import { classModules, currentAssignment, inCurrentModule, moduleLabel } from '../utils/classModules';
import { lazyWithRetry as lazy } from '../utils/loadChunk';
import useLessonTime from '../hooks/useLessonTime';
import { isBeforeStudentEnrollment } from '../utils/studentPause';
import useLearnerReports from '../hooks/useLearnerReports';
import { REPORT_SESSIONS } from '../utils/reportSchedule';
import ClassClosureNotice from '../components/ClassClosureNotice';
import { isClassClosed } from '../utils/studentPause';
import { normalizeZaloGroupLink } from '../utils/zaloGroupLink';
import ContentEmpty from '../components/common/ContentEmpty';
import ContentArt from '../components/common/ContentArt';
import PersonAvatar from '../components/common/PersonAvatar';
import useExamScheduleClock from '../hooks/useExamScheduleClock';
import PageState from '../components/common/PageState';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import { palette } from '../theme/designSystem';
import { LearnerWorkCard } from '../components/LearnerWorkList';
import { assignmentStatus, actionableAssignment, canListLearnerWork, examOpensAt, examStatus, workTime } from '../utils/learnerWorkStatus';
/* --- File: src/pages/StudentDashboard.js (UPGRADED v3.0) --- */
import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import '../styles/liquidGlass.css';
import { Typography, Space, Spin, message, Row, Col, Tag, Card, Alert, Button, Modal, Grid, Tooltip, Progress } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, RightOutlined, ArrowUpOutlined } from '@ant-design/icons';
import {
  MessageOutlined, CalendarOutlined, FileTextOutlined, ClockCircleOutlined, TrophyOutlined,
  WarningOutlined, UserOutlined, BookOutlined, LineChartOutlined, ScheduleOutlined, SafetyOutlined,
  RocketOutlined, BarChartOutlined,
} from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { collection, query, where, or, getDocs, documentId } from 'firebase/firestore';
import { useAuth } from '../context/UserContext';
import useClassTeacherAvatars from '../hooks/useClassTeacherAvatars';
import moment from 'moment';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useLearnerIdentity, useLearnerLessons, useLearnerWork } from '../hooks/useLearnerStudy';
import { subscribeIn } from '../services/firebase/scopedSubscription';

const FinalEvaluationModal = lazy(() => import('../components/FinalEvaluationModal'));

const { Title, Text } = Typography;
const { useBreakpoint } = Grid;

const ATTENDANCE_MAPPING = {
    present:        { label: 'Có mặt',     color: '#34d399', bg: 'rgba(16,185,129,0.25)', icon: <CheckCircleOutlined /> },
    late:           { label: 'Đi trễ',     color: '#fbbf24', bg: 'rgba(245,158,11,0.25)', icon: <ClockCircleOutlined /> },
    absent:         { label: 'Vắng mặt',   color: '#f87171', bg: 'rgba(239,68,68,0.25)', icon: <CloseCircleOutlined /> },
    with_permission:{ label: 'Nghỉ có phép', color: '#a78bfa', bg: 'rgba(139,92,246,0.25)', icon: <FileTextOutlined /> },
};


// ─── NOTIFICATION BELL COMPONENT ───────────────────────────────────────────

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: palette.primary, indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
    blue: '#3b82f6', blueBg: '#dbeafe',
    emerald: '#10b981', emeraldBg: '#d1fae5',
    amber: '#f59e0b', amberBg: '#fef3c7',
    red: '#ef4444', redBg: '#fee2e2',
    purple: '#8b5cf6', purpleBg: '#f3e8ff',
    orange: '#f97316', orangeBg: '#fff7ed',
    slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155',
    slate600: '#475569', slate500: '#64748b', slate400: '#94a3b8',
    slate300: '#cbd5e1', slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────
const SD_CSS = `
    .sd3-root { font-family: var(--cd-font-body) !important; }
    .sd3-root * { box-sizing: border-box; }

    /* Background */
    .sd3-bg {
        min-height: 100vh;
        background: linear-gradient(160deg, #e8eeff 0%, #f0f4ff 40%, #f5f0ff 100%);
        background-image:
            radial-gradient(ellipse at 0% 0%, rgba(99,102,241,.13) 0%, transparent 45%),
            radial-gradient(ellipse at 100% 0%, rgba(139,92,246,.09) 0%, transparent 40%),
            radial-gradient(ellipse at 50% 100%, rgba(16,185,129,.06) 0%, transparent 50%);
    }

    /* Animations */
    @keyframes sd3FadeUp { from{opacity:0;transform:translateY(16px)} to{opacity:1;transform:translateY(0)} }
    @keyframes sd3Pop    { from{opacity:0;transform:scale(0.94)} to{opacity:1;transform:scale(1)} }
    @keyframes sd3Pulse  { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.55;transform:scale(1.2)} }
    @keyframes sd3Shimmer{ 0%{background-position:-200px 0} 100%{background-position:calc(200px + 100%) 0} }
    @keyframes sd3Aurora { 0%,100%{background-position:0% 50%} 50%{background-position:100% 50%} }
    .fu  { animation: sd3FadeUp .42s cubic-bezier(.16,1,.3,1) both; }
    .fu1 { animation-delay:.05s; } .fu2 { animation-delay:.1s; } .fu3 { animation-delay:.15s; } .fu4 { animation-delay:.2s; }
    .pop { animation: sd3Pop .38s cubic-bezier(.16,1,.3,1) both; }

    /* Glass 2.0 — layered shadows + inner border */
    .sd3-glass {
        background: rgba(255,255,255,.75) !important;
        backdrop-filter: blur(40px) saturate(180%) !important;
        -webkit-backdrop-filter: blur(40px) saturate(180%) !important;
        border: 1px solid rgba(148,163,184,0.3) !important;
        box-shadow:
            0 0 0 1px rgba(255,255,255,.6) inset,
            0 2px 4px rgba(0,0,0,.02),
            0 8px 24px rgba(99,102,241,.07),
            0 24px 48px rgba(99,102,241,.04) !important;
    }

    /* Hover effects */
    .sd3-lift { transition: transform .22s cubic-bezier(.34,1.56,.64,1), box-shadow .22s !important; }
    .sd3-lift:hover { transform: translateY(-4px) !important; box-shadow: 0 16px 40px rgba(99,102,241,.14) !important; }

    /* Stat cards */
    .sd3-stat { border-radius: 24px; padding: 22px 24px; height: 100%; position: relative; overflow: hidden; cursor: pointer; }
    .sd3-stat::after { content:''; position:absolute; top:-30px; right:-30px; width:120px; height:120px; border-radius:50%; background:rgba(255,255,255,.06); }
    .sd3-stat:hover { transform: translateY(-5px); }


    /* Attendance dot */
    .att-dot { width: 13px; height: 13px; border-radius: 50%; transition: transform .15s, box-shadow .15s; display: inline-block; cursor: pointer; }
    .att-dot:hover { transform: scale(1.4); box-shadow: 0 0 8px rgba(0,0,0,.15); }

    /* Scrollbar */
    .sd3-scroll::-webkit-scrollbar { width: 5px; }
    .sd3-scroll::-webkit-scrollbar-thumb { background: ${C.slate200}; border-radius: 4px; }

    /* HP badge */
    .hp-badge { background: linear-gradient(135deg, ${C.indigo}, ${C.purple}); --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b); border-radius: 20px; padding: 3px 12px; font-size: 12px; font-weight: 800; display: inline-flex; align-items: center; gap: 4px; }

    /* Btn glow */
    .btn-glow-sd { background: linear-gradient(135deg, ${C.indigo}, ${C.purple}) !important; --page-ink: #fff; --page-muted: #e2e8f0; color: var(--page-ink, #1e293b) !important; border: none !important; box-shadow: 0 4px 18px rgba(99,102,241,.32) !important; transition: all .2s !important; }
    .btn-glow-sd:hover { transform: translateY(-2px) !important; box-shadow: 0 8px 24px rgba(99,102,241,.42) !important; }

    /* Alert */
    .sd3-warning-banner { background: linear-gradient(135deg, #fef3c7, #fef9c3); border: 1.5px solid #fde68a; border-radius: 18px; padding: 14px 20px; display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }

    /* Session history */
    .sd3-session-row { padding: 13px 18px; background: #fff; border-radius: 16px; border: 1px solid ${C.slate100}; margin-bottom: 8px; display: flex; align-items: center; gap: 14px; transition: all .18s; cursor: pointer; }
    .sd3-session-row:hover { border-color: ${C.indigoBorder}; background: ${C.indigoBg}; transform: translateX(4px); }

    /* Mobile */
    @media (max-width: 768px) { .hide-md { display: none !important; } }
    @media (max-width: 576px) { .hide-sm { display: none !important; } }
`;

// ─── COMPONENT: STAT CARD ─────────────────────────────────────────────────────
const StatCard = ({ title, value, suffix, icon, color, bg, trend, onClick }) => (
    <div className="liquid-glass lg-stat student-summary-stat" onClick={onClick}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <div style={{ width: 46, height: 46, borderRadius: 10, background: `${color}25`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 16px ${color}30` }}>
                {React.cloneElement(icon, { style: { fontSize: 22, color } })}
            </div>
            {trend !== undefined && (
                <div className="lg-tag" style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px' }}>
                    {trend >= 0 ? <ArrowUpOutlined style={{ fontSize: 9 }} /> : '▼'} {Math.abs(trend)}%
                </div>
            )}
        </div>
        <div className="lg-stat__label" style={{ color, marginBottom: 6 }}>{title}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
            <span className="lg-stat__value" style={{ fontSize: 36, lineHeight: 1, color, background: 'none', WebkitTextFillColor: color }}>{value}</span>
            {suffix && <span className="lg-stat__sub">{suffix}</span>}
        </div>
    </div>
);

// ─── COMPONENT: NEXT LESSON HERO ─────────────────────────────────────────────
const NextLessonHero = ({ lesson, timeUntil, teacherPhoto }) => (
    <div className="liquid-glass lg-card--glow-cyan fu student-next-lesson" style={{ borderRadius: 16, color: "var(--page-ink, #1e293b)", padding: '28px 32px', marginBottom: 22, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: -60, right: -40, width: 240, height: 240, background: 'rgba(59,130,246,0.3)', filter: 'blur(90px)', borderRadius: '50%', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', bottom: -60, left: 40, width: 200, height: 200, background: 'rgba(139,92,246,0.3)', filter: 'blur(80px)', borderRadius: '50%', pointerEvents: 'none' }} />
        <Row gutter={[24, 16]} align="middle" style={{ position: 'relative', zIndex: 1 }}>
            <Col xs={24} md={15}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
                    <div style={{ background: 'rgba(99,102,241,0.2)', border: '1px solid rgba(99,102,241,0.4)', borderRadius: 16, padding: '4px 14px', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                        <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', width: 6, height: 6, background: '#818cf8', borderRadius: '50%', animation: 'sd3Pulse 2s infinite' }} />
                        <span style={{ color: '#1e40af', fontWeight: 700, fontSize: 11, letterSpacing: '1.5px' }}>BUỔI HỌC TIẾP THEO</span>
                    </div>
                    {timeUntil && (
                        <div style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 16, padding: '4px 14px' }}>
                            <span style={{ color: '#166534', fontWeight: 700, fontSize: 11 }}>{timeUntil}</span>
                        </div>
                    )}
                </div>
                <div style={{ fontSize: 26, fontWeight: 700, color: "var(--page-ink, #1e293b)", lineHeight: 1.2, letterSpacing: '-.5px', marginBottom: 12 }}>{lesson.className}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: "var(--page-muted, #475569)", fontSize: 13.5 }}>
                        <BookOutlined style={{ color: '#818cf8' }} />
                        <span style={{ fontWeight: 600 }}>HP {lesson.hocPhan} · Buổi {lesson.buoi}</span>
                    </div>
                    {lesson.teacherName && <>
                        <span style={{ color: "var(--page-muted, #475569)" }}>·</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: "var(--page-muted, #475569)", fontSize: 13.5 }}>
                            <PersonAvatar size={18} name={lesson.teacherName} photoURL={teacherPhoto} />
                            <span style={{ fontWeight: 600 }}>{lesson.teacherName}</span>
                        </div>
                    </>}
                </div>
            </Col>
            <Col xs={24} md={9}>
                <div style={{ background: 'rgba(255,255,255,0.08)', backdropFilter: 'blur(20px)', padding: '20px 22px', borderRadius: 16, border: '1px solid rgba(148,163,184,0.3)', textAlign: 'center' }}>
                    <div style={{ fontSize: 10.5, color: "var(--page-muted, #475569)", fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.2px', marginBottom: 8 }}>Giờ vào lớp</div>
                    <div style={{ fontSize: 46, fontWeight: 700, color: '#1d4ed8', lineHeight: 1, marginBottom: 8, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{lesson.startTime}</div>
                    <div style={{ fontSize: 14, color: "var(--page-muted, #475569)", fontWeight: 600 }}>{moment(lesson.date).format('dddd, DD/MM/YYYY')}</div>
                </div>
            </Col>
        </Row>
    </div>
);

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
function StudentDashboard() {
    const { hasRole } = useAuth();
    const identity = useLearnerIdentity();
    const { currentUserId, studentId, parentView, staffView, allClasses, allUsers } = identity;
    const navigate = useNavigate();
    const isMobile = !useBreakpoint().md;
    const [staffLoading, setLoading] = useState(true);
    const [publishableReports, setPublishableReports] = useState([]);
    const [messageApi, contextHolder] = message.useMessage();
    const [allSubjects, setAllSubjects] = useState(null);
    const { items: studentLessons, loading: lessonsLoading, error: lessonsError } = useLearnerLessons(identity);
    const { pending: pendingReports, signatureError } = useLearnerReports(staffView ? null : studentId, studentLessons);
    const { items: studentAssignments, results: studentSubmissions, loading: assignmentsLoading, error: assignmentError } = useLearnerWork('assignment', identity);
    const { items: studentExams, results: studentExamResults, loading: examsLoading, error: examError } = useLearnerWork('exam', identity);
    const [params, setParams] = useSearchParams();
    const attendanceLessonId = params.get('attendanceLessonId');
    const [isFinalEvalModalOpen, setIsFinalEvalModalOpen] = useState(false);
    const [reportParams, setReportParams] = useState(null);
    const [localSession, setSelectedSession] = useState(null);
    const selectedSession = attendanceLessonId
        ? studentLessons.find(lesson => lesson.key === attendanceLessonId) : localSession;

    // ── FETCH TEACHER/ADMIN REPORTS ───────────────────────────────────────────
    const fetchPublishableReports = useCallback(async () => {
        if (!currentUserId) return;
        try {
            setLoading(true);
            const qClass = !hasRole('admin')
                ? query(collection(db, 'classes'), or(where('teacherId', '==', currentUserId), where('teacherIds', 'array-contains', currentUserId)))
                : query(collection(db, 'classes'));
            const [classesSnap, subjectsSnap] = await Promise.all([getDocs(qClass), getDocs(collection(db, 'subjects'))]);
            const allClasses  = classesSnap.docs.map(d => ({ key: d.id, ...d.data() }));
            const subjectsMap = new Map(subjectsSnap.docs.map(d => [d.id, d.data().subjectName]));
            setAllSubjects(subjectsSnap.docs.map(d => ({ key: d.id, ...d.data() })));
            const classIds = allClasses.map(c => c.key);
            if (!classIds.length) { setPublishableReports([]); setLoading(false); return; }
            const lessons = await Promise.all(classIds.map(id => getDocs(query(collection(db, 'lessons'),
                where('classId', '==', id), where('buoi', 'in', REPORT_SESSIONS), where('status', '==', 'completed')))));
            setPublishableReports(lessons.flatMap(snapshot => snapshot.docs).map(d => {
                const l = { key: d.id, ...d.data() };
                const cl = allClasses.find(c => c.key === l.classId);
                return { key: l.key, className: cl?.className, subjectName: subjectsMap.get(l.subjectId) || 'N/A', sessionBuoi: l.buoi, classId: l.classId, hocPhan: l.hocPhan, date: l.date, studentIds: (cl?.studentIds || []).filter(id => !isBeforeStudentEnrollment(cl, id, l)) };
            }));
        } catch { messageApi.error('Không thể tải danh sách báo cáo.'); } finally { setLoading(false); }
    }, [currentUserId, hasRole, messageApi]);

    useEffect(() => {
        if (staffView) fetchPublishableReports();
    }, [staffView, fetchPublishableReports]);
    useEffect(() => {
        if (staffView || !studentId) return;
        return subscribeIn('subjects', documentId(), allClasses.map(c => c.subjectId), setAllSubjects);
    }, [staffView, studentId, allClasses]);

    const lessonTime = useLessonTime();

    // ── STATS ─────────────────────────────────────────────────────────────────
    const noAttendanceClasses = useMemo(() => new Set(allClasses.filter(cls => cls.attendanceRequired === false).map(cls => cls.key)), [allClasses]);
    const modules = useMemo(() => classModules(studentLessons, noAttendanceClasses), [studentLessons, noAttendanceClasses]);
    const stats = useMemo(() => {
        if (!studentId || studentLessons.length === 0) return { currentHP: '—', total: 0, completed: 0, attendanceCompleted: 0, present: 0, absent: 0, nextLesson: null, warning: null };
        const currentHP = moduleLabel(modules) || '—';
        const hpLessons   = studentLessons.filter(l => inCurrentModule(l, modules));
        const hpCompleted = hpLessons.filter(l => l.status === 'completed');
        const closedIds = new Set(allClasses.filter(isClassClosed).map(cls => cls.key));
        let present = 0, absent = 0;
        const absencesByClass = new Map();
        hpCompleted.forEach(l => {
            const s = noAttendanceClasses.has(l.classId) ? null : l.studentAttendance?.[studentId];
            if (['present','late'].includes(s)) present++;
            if (['absent','with_permission'].includes(s)) absent++;
            if (s === 'absent' && !closedIds.has(l.classId)) {
                absencesByClass.set(l.classId, (absencesByClass.get(l.classId) || 0) + 1);
            }
        });
        const nextLesson = studentLessons.filter(l => moment(`${l.date} ${l.startTime}`).isAfter(lessonTime) && l.status === 'scheduled').sort((a, b) => moment(`${a.date} ${a.startTime}`).valueOf() - moment(`${b.date} ${b.startTime}`).valueOf())[0];
        const warning = [...absencesByClass].filter(([, count]) => count > 2).map(([id, count]) => {
            const name = allClasses.find(cls => cls.key === id)?.className;
            return `Bạn đã vắng ${count} buổi trong học phần hiện tại${name ? ' của lớp ' + name : ''}.`;
        }).join(' ');
        return { currentHP, total: hpLessons.length, completed: hpCompleted.length, attendanceCompleted: hpCompleted.filter(l => !noAttendanceClasses.has(l.classId)).length, present, absent, nextLesson, warning };
    }, [studentLessons, studentId, allClasses, noAttendanceClasses, modules, lessonTime]);

    // ── DERIVED DATA ──────────────────────────────────────────────────────────
    const nextTeacherId = stats.nextLesson?.teacherId;
    const nextTeacherAvatars = useClassTeacherAvatars(nextTeacherId && stats.nextLesson?.classId);
    const nextTeacherPhoto = nextTeacherId
        ? allUsers?.find(user => user.key === nextTeacherId)?.photoURL || nextTeacherAvatars[nextTeacherId]
        : undefined;
    const studentInfo = allUsers.find(user => user.key === studentId);
    const studentName = studentInfo?.displayName || studentInfo?.name || 'Học sinh';
    const enrolledClasses = allClasses.filter(classroom => classroom.studentIds?.includes(studentId)
        && classroom.studentStatuses?.[studentId]?.status !== 'withdrawn');
    const showAttendance = enrolledClasses.some(cls => cls.attendanceRequired !== false);
    const workFirst = !showAttendance;
    const attendanceRate = stats.attendanceCompleted > 0 ? Math.round(stats.present * 100 / stats.attendanceCompleted) : 0;

    const timeUntilNext = stats.nextLesson ? (() => {
        const d = moment.duration(moment(`${stats.nextLesson.date} ${stats.nextLesson.startTime}`).diff(lessonTime));
        if (d.asDays() >= 1) return `${Math.floor(d.asDays())} ngày nữa`;
        if (d.asHours() >= 1) return `${Math.floor(d.asHours())} giờ nữa`;
        return `${Math.max(1, Math.ceil(d.asMinutes()))} phút nữa`;
    })() : null;

    // ─────────────────────────────────────────────────────────────────────────
    const now = useExamScheduleClock(useMemo(() => [...studentAssignments, ...studentExams], [studentAssignments, studentExams]), studentSubmissions);
    const assignmentRows = studentAssignments.filter(item => {
        const result = studentSubmissions.get(item.key);
        return canListLearnerWork(item, result, now) &&
            (workFirst || currentAssignment(item, result, modules, now));
    }).map(item => {
        const result = studentSubmissions.get(item.key);
        return { item, result, status: assignmentStatus(item, result, now) };
    });
    const pendingAssignments = assignmentRows.filter(({ item, result }) => actionableAssignment(item, result, now));
    const completedAssignments = assignmentRows.filter(({ status }) => ['submitted', 'graded'].includes(status));

    const currentHpExams = useMemo(() =>
        workFirst ? studentExams : studentExams.filter(e => inCurrentModule(e, modules) ||
            ['inProgress', 'ready', 'upcoming'].includes(examStatus(e, studentExamResults.get(e.key), parentView, now))),
    [studentExams, modules, workFirst, studentExamResults, parentView, now]);

    const examRows = currentHpExams.filter(item => canListLearnerWork(item, studentExamResults.get(item.key), now, true)).map(item => {
        const result = studentExamResults.get(item.key);
        return { item, result, status: examStatus(item, result, parentView, now) };
    });
    const pendingExams = examRows.filter(({ status }) => ['ready', 'inProgress'].includes(status));
    const upcomingExams = examRows.filter(({ status }) => status === 'upcoming').map(({ item }) => item)
        .sort((a, b) => examOpensAt(a) - examOpensAt(b));
    const totalUrgent = pendingAssignments.length + pendingExams.length;
    const dueTime = ({ item, status, result }) => workTime(status === 'returned' ? result?.resubmitBy : item.dueDate) || Infinity;
    const overviewAssignments = pendingAssignments.sort((a, b) => dueTime(a) - dueTime(b)).slice(0, 8);
    const upcomingExamCards = upcomingExams.slice(0, 3);
    const recentAssignments = workFirst ? [...completedAssignments].sort((a, b) =>
        (workTime(b.result?.gradedAt ?? b.result?.submittedAt) || 0) - (workTime(a.result?.gradedAt ?? a.result?.submittedAt) || 0)) : completedAssignments;

    // ── HANDLERS ──────────────────────────────────────────────────────────────
    const handleOpenReport = report => {
        setReportParams(report);
        setIsFinalEvalModalOpen(true);
    };
    const handleCloseFinalEval = () => {
        setIsFinalEvalModalOpen(false);
        setReportParams(null);
        fetchPublishableReports();
    };
    const handleOpenSessionDetail = lesson => setSelectedSession(lesson);
    const handleCloseSessionDetail = () => {
        if (attendanceLessonId) {
            const next = new URLSearchParams(params);
            next.delete('attendanceLessonId');
            setParams(next);
        }
        setSelectedSession(null);
    };
    const taskAction = (action, item) => {
        const id = encodeURIComponent(item.key);
        if (action === 'exam') navigate(`/exam-room/${id}`);
        else if (action === 'viewExam') navigate(`/exams?examReviewId=${id}`);
        else navigate(`/assignments?assignmentId=${id}${action === 'view' ? '&mode=view' : ''}`);
    };

    // ── LOADING ───────────────────────────────────────────────────────────────
    if (staffView ? staffLoading : lessonsLoading) return <PageState title="Đang tải dữ liệu học tập" busy />;

    // ── ADMIN / TEACHER VIEW ──────────────────────────────────────────────────
    if (hasRole(['admin', 'teacher'])) return (
        <div className="lg-bg-aurora sd3-root" style={{ padding: isMobile ? '16px' : '32px 40px', minHeight: '100vh' }}>
            {contextHolder}
            <style dangerouslySetInnerHTML={{ __html: SD_CSS }} />
            <Alert message="Chế độ Quản lý" description="Đây là Dashboard học sinh. Dùng menu bên trái để vào tính năng dành cho Giáo viên/Admin." type="info" showIcon style={{ marginBottom: 24, borderRadius: 10, border: 'none', background: '#eff6ff' }} />
            <div className="liquid-glass fu" style={{ borderRadius: 16, padding: 28 }}>
                <Title level={4} style={{ margin: '0 0 20px', color: "var(--page-ink, #1e293b)" }}>Báo cáo cần xử lý ({publishableReports.length})</Title>
                <Row gutter={[16, 16]}>
                    {publishableReports.map(item => (
                        <Col key={item.key} xs={24} sm={12} md={8} lg={6}>
                            <div className="liquid-glass sd3-lift" style={{ borderRadius: 10, padding: '20px 22px', cursor: 'pointer' }} onClick={() => handleOpenReport(item)}>
                                <span className="lg-tag" style={{ marginBottom: 10 }}>Buổi {item.sessionBuoi} · HP {item.hocPhan}</span>
                                <div style={{ fontWeight: 700, color: "var(--page-ink, #1e293b)", fontSize: 15, marginBottom: 14 }}>{item.className}</div>
                                <Button className="btn-glow-sd" block style={{ borderRadius: 16, fontWeight: 700 }}>Xử lý Báo cáo</Button>
                            </div>
                        </Col>
                    ))}
                    {publishableReports.length === 0 && <Col span={24}><ContentEmpty description="Không có báo cáo nào cần xử lý" /></Col>}
                </Row>
            </div>
            <Suspense fallback={<Spin />}>
            {isFinalEvalModalOpen && <FinalEvaluationModal open={isFinalEvalModalOpen} onCancel={handleCloseFinalEval} reportParams={reportParams} onReportPublished={handleCloseFinalEval} allUsers={allUsers} />}
            </Suspense>
        </div>
    );

    if (!studentId) return <div className="sd3-root"><Alert message="Lỗi" description="Không tìm thấy thông tin học sinh." type="error" /></div>;

    // ── STUDENT / PARENT RENDER ───────────────────────────────────────────────
    return (
        <div className={`sd3-root learner-dashboard${workFirst ? ' learner-dashboard--work-first' : ''}`}>
            <style dangerouslySetInnerHTML={{ __html: SD_CSS }} />
            {contextHolder}
            <header className="cd-information-panel learner-home-profile" aria-label="Thông tin học sinh và lớp học">
                <div className="learner-home-identity">
                    <PersonAvatar name={studentName} photoURL={studentInfo?.photoURL} size={64} className="learner-home-avatar" />
                    <div>
                        <p className="learner-home-label">{parentView ? 'Học sinh được liên kết' : 'Trang chủ học sinh'}</p>
                        {parentView ? <h2>{studentName}</h2> : <h1>{studentName}</h1>}
                        {!workFirst && stats.total > 0 && <p className="learner-home-progress">
                            Học phần {stats.currentHP} · Đã hoàn thành {stats.completed}/{stats.total} buổi
                        </p>}
                    </div>
                </div>
                <section className="learner-home-classes" aria-label="Lớp học">
                    <p className="learner-home-label">Lớp học</p>
                    {enrolledClasses.length ? <ul>
                        {enrolledClasses.map(classroom => {
                            const subject = classroom.subjectName || allSubjects?.find(item => item.key === classroom.subjectId)?.subjectName;
                            const className = classroom.className || subject || 'Lớp học';
                            const groupUrl = !parentView && normalizeZaloGroupLink(classroom.zaloGroupUrl);
                            return <li key={classroom.key}>
                                <strong>{className}</strong>
                                {isClassClosed(classroom) && <Tag color="gold">Tạm đóng</Tag>}
                                {classroom.attendanceRequired === false && <Tag color="cyan">Không điểm danh</Tag>}
                                {groupUrl && <Button size="small" className="learner-home-zalo" href={groupUrl}
                                    target="_blank" rel="noopener noreferrer" aria-label={`Vào nhóm Zalo của ${className}`}
                                    icon={<MessageOutlined aria-hidden="true" />}>Vào nhóm Zalo</Button>}
                                {subject && subject !== classroom.className && classroom.className && <small>{subject}</small>}
                            </li>;
                        })}
                    </ul> : <p>Chưa có lớp được phân công.</p>}
                </section>
                {!parentView && <div className="learner-home-actions">
                    <Button href="/profile" icon={<UserOutlined />}>Hồ sơ cá nhân</Button>
                    <Button type="primary" href={`/portfolio/${studentId}`} target="_blank" rel="noopener noreferrer" icon={<RocketOutlined />}>
                        Portfolio
                    </Button>
                </div>}
            </header>
            {signatureError && <Alert showIcon type="warning" message="Chưa tải được trạng thái xác nhận báo cáo."
                action={<Link to="/reports">Xem báo cáo</Link>} />}
            {!lessonsError && pendingReports.length > 0 && <Alert showIcon type="warning" style={{ marginBottom: 16 }}
                message={pendingReports.length + (parentView ? ' báo cáo chờ học sinh xác nhận' : ' báo cáo cần xác nhận')}
                description={<Space direction="vertical" size={6}>
                    {pendingReports.map(({ lesson }) => <Link key={lesson.key}
                        to={'/reports?reportLessonId=' + encodeURIComponent(lesson.key)}>
                        {parentView ? 'Xem báo cáo' : 'Đọc và xác nhận'} · Học phần {lesson.hocPhan} · {lesson.className || lesson.subjectName}
                    </Link>)}
                </Space>} />}
            {!workFirst && stats.nextLesson && <NextLessonHero lesson={stats.nextLesson} timeUntil={timeUntilNext} teacherPhoto={nextTeacherPhoto} />}
            {workFirst && <nav className="learner-work-shortcuts" aria-label="Đi nhanh">
                <Link to="/assignments" data-kind="assignment">
                    <FileTextOutlined aria-hidden="true" />
                    <span><strong>Bài tập</strong><small>{assignmentsLoading || assignmentError ? 'Xem danh sách bài tập' : `${pendingAssignments.length} bài cần làm`}</small></span>
                    <RightOutlined aria-hidden="true" />
                </Link>
                <Link to="/exams" data-kind="exam">
                    <TrophyOutlined aria-hidden="true" />
                    <span><strong>Bài thi</strong><small>{examsLoading || examError || parentView ? 'Lịch thi và điểm công bố' : `${pendingExams.length} có thể làm · ${upcomingExams.length} sắp mở`}</small></span>
                    <RightOutlined aria-hidden="true" />
                </Link>
                <Link to="/gradebook" data-kind="grades">
                    <BarChartOutlined aria-hidden="true" />
                    <span><strong>Sổ điểm</strong><small>Kết quả đã công bố</small></span>
                    <RightOutlined aria-hidden="true" />
                </Link>
            </nav>}
            <section className="liquid-glass learner-tasks" aria-labelledby="learner-tasks-title">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
                    <h2 id="learner-tasks-title" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: C.slate900, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className="cd-info-art"><ContentArt name="exam" /></span> Việc cần làm
                        {/* Badge HP hiện tại — cho thấy đang filter đúng HP */}
                        {!workFirst && <span className="lg-tag" style={{ fontSize: 11 }}>HP {stats.currentHP}</span>}
                    </h2>
                    {totalUrgent > 0 && <div style={{ background: C.redBg, color: '#b91c1c', borderRadius: 16, padding: '3px 11px', fontSize: 11, fontWeight: 700 }}>{totalUrgent} chưa xong</div>}
                </div>

                {examError || assignmentError
                    ? <Alert type="warning" showIcon message="Một phần dữ liệu học tập chưa tải được" />
                    : (examsLoading || assignmentsLoading) && <PageState title="Đang tải bài tập và bài thi" busy />}
                {pendingExams.map(row => <LearnerWorkCard key={row.item.key} {...row} type="exam" parentView={parentView} onAction={taskAction} />)}
                {overviewAssignments.map(row =>
                    <LearnerWorkCard key={row.item.key} {...row} type="assignment" parentView={parentView} onAction={taskAction} now={now} />)}

                {totalUrgent === 0 && !examsLoading && !assignmentsLoading && !examError && !assignmentError && (
                    <div style={{ textAlign: 'center', padding: '36px 0' }}>
                        <div style={{ fontWeight: 700, color: palette.success, fontSize: 15, marginBottom: 4 }}>
                            {workFirst ? 'Hiện chưa có bài cần làm' : 'Hiện không có bài đang mở cần làm'}
                        </div>
                        {!workFirst && <Text style={{ color: palette.muted, fontSize: 13 }}>Xem danh sách bài tập để kiểm tra bài đã đóng.</Text>}
                    </div>
                )}

                {workFirst && upcomingExamCards.length > 0 && (
                    <div className="learner-home-task-group">
                        <h3>Bài thi sắp mở</h3>
                        {upcomingExamCards.map(item =>
                            <LearnerWorkCard key={item.key} item={item} type="exam" status="upcoming" parentView={parentView} onAction={taskAction} now={now} />)}
                    </div>
                )}
                {recentAssignments.length > 0 && (
                    <div style={{ marginTop: 18, paddingTop: 16, borderTop: `1px solid ${C.slate100}` }}>
                        <div style={{ fontSize: 11, color: "var(--page-muted, #475569)", fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.8px', marginBottom: 10 }}>Đã hoàn thành gần đây</div>
                        {recentAssignments.slice(0, 3).map(row =>
                            <LearnerWorkCard key={row.item.key} {...row} type="assignment" parentView={parentView} onAction={taskAction} now={now} />)}
                    </div>
                )}
            </section>
            {workFirst && <Link className="learner-home-deadlines" to="/schedule"><CalendarOutlined aria-hidden="true" /> Xem lịch thi và hạn nộp <RightOutlined aria-hidden="true" /></Link>}
            {workFirst && stats.nextLesson && <NextLessonHero lesson={stats.nextLesson} timeUntil={timeUntilNext} teacherPhoto={nextTeacherPhoto} />}
            {!workFirst && <Card title="Đi nhanh" size="small" style={{ marginBottom: 16 }}>
                <div className="cd-content-grid">
                    <Link className="cd-quick-link" to="/assignments">
                        <FileTextOutlined className="cd-quick-link-icon" />
                        <span><strong>Bài tập</strong><small>{pendingAssignments.length} bài cần làm</small></span>
                        <span aria-hidden="true">›</span>
                    </Link>
                    <Link className="cd-quick-link" to="/exams">
                        <TrophyOutlined className="cd-quick-link-icon" />
                        <span><strong>Bài thi</strong><small>{parentView ? 'Lịch thi và điểm công bố' : `${pendingExams.length + upcomingExams.length} bài chưa làm`}</small></span>
                        <span aria-hidden="true">›</span>
                    </Link>
                    <Link className="cd-quick-link" to="/schedule">
                        <CalendarOutlined className="cd-quick-link-icon" />
                        <span><strong>Lịch học</strong><small>Buổi học và các hạn sắp tới</small></span>
                        <span aria-hidden="true">›</span>
                    </Link>
                    <Link className="cd-quick-link" to="/reports">
                        <BookOutlined className="cd-quick-link-icon" />
                        <span><strong>Báo cáo học phần</strong><small>Điểm danh và nhận xét</small></span>
                        <span aria-hidden="true">›</span>
                    </Link>
                </div>
            </Card>}

            {lessonsError && <Alert showIcon type="warning" message="Chưa tải được buổi học" />}
            <ClassClosureNotice classes={allClasses} studentId={studentId} />

            {/* ── WARNING ──────────────────────────────────────────────────── */}
            {stats.warning && (
                <div className="liquid-glass fu" style={{ borderRadius: 10, padding: '14px 20px', marginBottom: 18, display: 'flex', alignItems: 'center', gap: 12, borderColor: 'rgba(245,158,11,0.3)', background: 'rgba(245,158,11,0.1)' }}>
                    <WarningOutlined style={{ color: '#fbbf24', fontSize: 22, flexShrink: 0 }} />
                    <Text style={{ color: '#fbbf24', fontWeight: 600, flex: 1 }}>{stats.warning}</Text>
                </div>
            )}

            {/* ── NEXT LESSON ──────────────────────────────────────────────── */}

            {/* ── STAT CARDS ───────────────────────────────────────────────── */}
            {!workFirst && <Row gutter={[14, 14]} style={{ marginBottom: 22 }}>
                {[
                    showAttendance && { title: 'Có mặt',       value: stats.present,   suffix: 'buổi', icon: <CheckCircleOutlined />, color: C.emerald, bg: C.emeraldBg },
                    showAttendance && { title: 'Vắng mặt',     value: stats.absent,    suffix: 'buổi', icon: <CloseCircleOutlined />, color: C.red,     bg: C.redBg     },
                    showAttendance && { title: 'Chuyên cần',   value: `${attendanceRate}`, suffix: '%', icon: <SafetyOutlined />,     color: C.blue,    bg: C.blueBg    },
                    { title: 'Bài cần làm', value: pendingAssignments.length, suffix: 'bài', icon: <FileTextOutlined />, color: C.amber, bg: C.amberBg },
                ].filter(Boolean).map((s, i) => (
                    <Col key={i} xs={12} md={6}>
                        <div className={`fu fu${i + 1}`}><StatCard {...s} /></div>
                    </Col>
                ))}
            </Row>}

            {!workFirst && <Row gutter={[20, 20]} style={{ marginTop: 16 }}>

                {/* CHUYÊN CẦN + LỊCH THI */}
                <Col xs={24}>
                    {/* Attendance ring */}
                    {showAttendance && <div className="liquid-glass" style={{ borderRadius: 16, padding: '22px 24px', marginBottom: 16 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "var(--page-ink, #1e293b)", marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <LineChartOutlined style={{ color: '#60a5fa' }} /> Chuyên cần HP {stats.currentHP}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 16 }}>
                            <Progress aria-label="Tỷ lệ chuyên cần" type="circle" percent={attendanceRate} size={86}
                                strokeColor={{ '0%': '#667eea', '100%': '#f093fb' }}
                                format={p => <div style={{ textAlign: 'center' }}><div style={{ fontSize: 18, fontWeight: 700, color: "var(--page-ink, #1e293b)", lineHeight: 1 }}>{p}%</div><div style={{ fontSize: 9, color: "var(--page-muted, #475569)", fontWeight: 700 }}>có mặt</div></div>} />
                            <div style={{ flex: 1 }}>
                                {[
                                    { label: 'Có mặt',       count: stats.present,   color: C.emerald, bg: C.emeraldBg },
                                    { label: 'Vắng',         count: stats.absent,    color: C.red,     bg: C.redBg     },
                                    { label: 'Đã hoàn thành',count: stats.attendanceCompleted, color: C.blue,    bg: C.blueBg    },
                                ].map(it => (
                                    <div key={it.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 9 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: "var(--page-muted, #475569)", fontWeight: 600 }}>
                                            <div style={{ width: 8, height: 8, borderRadius: '50%', background: it.color, boxShadow: `0 0 8px ${it.color}60` }} />{it.label}
                                        </div>
                                        <span className="lg-tag" style={{ padding: '2px 11px', fontSize: 12 }}>{it.count}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                        {/* Attendance dot row */}
                        <div style={{ paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                            <div style={{ fontSize: 11, color: "var(--page-muted, #475569)", fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.8px', marginBottom: 10 }}>Lịch sử điểm danh</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                                {studentLessons.filter(l => inCurrentModule(l, modules) && !noAttendanceClasses.has(l.classId)).map(l => {
                                    const s = l.status === 'completed' ? (l.studentAttendance?.[studentId] || 'absent') : 'upcoming';
                                    const colors = { present: C.emerald, late: C.amber, absent: C.red, with_permission: C.purple, upcoming: C.slate200 };
                                    const labels = { present: 'Có mặt', late: 'Đi trễ', absent: 'Vắng', with_permission: 'Có phép', upcoming: 'Sắp tới' };
                                    return (
                                        <Tooltip key={l.key} title={`Buổi ${l.buoi}: ${labels[s]}`} placement="top">
                                            <div className="att-dot" style={{ background: colors[s], border: s === 'upcoming' ? `1.5px dashed ${C.slate300}` : 'none', boxShadow: s !== 'upcoming' ? `0 2px 6px ${colors[s]}50` : 'none' }} />
                                        </Tooltip>
                                    );
                                })}
                            </div>
                        </div>
                    </div>}

                    {/* Upcoming exams */}
                    {upcomingExamCards.length > 0 && (
                        <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', borderRadius: 16, padding: '20px 22px', border: '1px solid rgba(148,163,184,0.3)' }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: "var(--page-ink, #1e293b)", marginBottom: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <TrophyOutlined style={{ color: '#fbbf24' }} /> Kỳ thi sắp tới
                            </div>
                            {upcomingExamCards.map(e => (
                                <div key={e.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: 'rgba(255,255,255,.05)', borderRadius: 10, marginBottom: 8, border: '1px solid rgba(148,163,184,0.3)' }}>
                                    <div>
                                        <div style={{ fontSize: 13, fontWeight: 700, color: '#f1f5f9', marginBottom: 3 }}>{e.title}</div>
                                        <div style={{ fontSize: 11, color: C.slate500, display: 'flex', alignItems: 'center', gap: 5 }}>
                                            <ClockCircleOutlined style={{ fontSize: 10 }} /> {e.durationMinutes} phút · {moment(examOpensAt(e)).format('HH:mm DD/MM')}
                                        </div>
                                    </div>
                                    <div style={{ background: 'rgba(251,191,36,.15)', color: '#fbbf24', borderRadius: 10, padding: '3px 10px', fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap' }}>
                                        {moment(examOpensAt(e)).fromNow()}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Col>
            </Row>}

            {/* SESSION HISTORY */}
            {(!workFirst || studentLessons.some(lesson => lesson.status === 'completed')) &&
            <div className="liquid-glass" style={{ borderRadius: 16, padding: '22px 24px', marginTop: 20 }}>
                <div style={{ fontSize: 16, fontWeight: 700, color: C.slate900, marginBottom: 18, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <ScheduleOutlined style={{ color: C.purple }} /> Lịch sử học tập
                    <span className="lg-tag" style={{ fontSize: 11 }}>HP {stats.currentHP}</span>
                </div>
                {studentLessons.filter(l => !modules.has(l.classId) || Number(l.hocPhan) <= Number(modules.get(l.classId))).reverse().slice(0, 8).map(lesson => {
                    const done    = lesson.status === 'completed';
                    const att     = lesson.studentAttendance?.[studentId] || 'absent';
                    const attCfg  = noAttendanceClasses.has(lesson.classId)
                        ? { label: 'Hoàn thành', bg: C.indigoBg, color: C.indigo, icon: <CheckCircleOutlined /> } : ATTENDANCE_MAPPING[att];
                    const score   = lesson.studentScores?.[studentId];
                    return (
                        <div key={lesson.key} className="sd3-session-row" onClick={() => done && handleOpenSessionDetail(lesson)}>
                            <div style={{ width: 42, height: 42, borderRadius: 10, background: done ? attCfg.bg : C.indigoBg, color: done ? attCfg.color : C.indigo, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, border: `1.5px solid ${done ? attCfg.color + '40' : C.indigoBorder}`, flexShrink: 0 }}>
                                {done ? attCfg.icon : <ClockCircleOutlined />}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 700, color: C.slate800, fontSize: 13.5, marginBottom: 3 }}>Buổi {lesson.buoi}{lesson.title ? ` · ${lesson.title}` : ''}</div>
                                <div style={{ fontSize: 12, color: C.slate400, display: 'flex', gap: 8 }}>
                                    <span>{moment(lesson.date).format('DD/MM/YYYY')}</span>
                                    <span>·</span><span>{lesson.className}</span>
                                </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                                {score != null && <div style={{ background: C.blueBg, color: C.blue, borderRadius: 16, padding: '3px 12px', fontSize: 13, fontWeight: 700, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{score}</div>}
                                {done
                                    ? <span className="lg-tag" style={{ fontSize: 12 }}>{attCfg.label}</span>
                                    : <span className="lg-tag" style={{ fontSize: 12 }}>Sắp tới</span>}
                                {done && <RightOutlined style={{ fontSize: 10, color: C.slate300 }} />}
                            </div>
                        </div>
                    );
                })}
                {studentLessons.filter(l => !modules.has(l.classId) || Number(l.hocPhan) <= Number(modules.get(l.classId))).length === 0 && <ContentEmpty description="Chưa có buổi học nào" compact />}
            </div>}
            {/* SESSION DETAIL MODAL */}
            <Modal
                title={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', width: 40, height: 40, borderRadius: 10, background: `linear-gradient(135deg, ${C.indigo}, ${C.purple})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <ScheduleOutlined style={{ color: "var(--page-ink, #1e293b)", fontSize: 17 }} />
                        </div>
                        <div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: C.slate900 }}>{selectedSession?.title || `Buổi ${selectedSession?.buoi}`}</div>
                            <div style={{ fontSize: 12, color: C.slate400, fontWeight: 500 }}>{selectedSession ? moment(selectedSession.date).format('dddd, DD/MM/YYYY') : ''}</div>
                        </div>
                    </div>
                }
                open={Boolean(selectedSession)} onCancel={handleCloseSessionDetail}
                footer={<Button onClick={handleCloseSessionDetail} style={{ borderRadius: 16, fontWeight: 600 }}>Đóng lại</Button>}
                centered width={560}
                className="lg-modal"
                styles={{ body: { padding: '20px 24px 24px' } }}
            >
                {selectedSession && (
                    <Space direction="vertical" style={{ width: '100%' }} size={14}>
                        <Row gutter={12}>
                            {!noAttendanceClasses.has(selectedSession.classId) && <Col span={12}>
                                <div style={{ background: '#fff', padding: '16px 18px', borderRadius: 10, border: `1px solid ${C.slate100}`, textAlign: 'center' }}>
                                    <div style={{ fontSize: 11, color: C.slate400, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.8px', marginBottom: 10 }}>Điểm danh</div>
                                    {(() => {
                                        const m = ATTENDANCE_MAPPING[selectedSession.studentAttendance?.[studentId]];
                                        if (!m) return <span>Chưa điểm danh</span>;
                                        return <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: m.bg, color: m.color, padding: '8px 18px', borderRadius: 16, fontWeight: 700, fontSize: 14 }}>{m.icon} {m.label}</div>;
                                    })()}
                                </div>
                            </Col>}
                            <Col span={noAttendanceClasses.has(selectedSession.classId) ? 24 : 12}>
                                <div style={{ background: '#fff', padding: '16px 18px', borderRadius: 10, border: `1px solid ${C.slate100}`, textAlign: 'center' }}>
                                    <div style={{ fontSize: 11, color: C.slate400, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.8px', marginBottom: 10 }}>Điểm số</div>
                                    <div style={{ fontSize: 28, fontWeight: 700, color: C.blue, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                                        {selectedSession.studentScores?.[studentId] ?? <span style={{ color: C.slate300, fontSize: 15 }}>Chưa có</span>}
                                    </div>
                                </div>
                            </Col>
                        </Row>
                        <div style={{ background: '#fff', padding: '18px 20px', borderRadius: 10, border: `1px solid ${C.slate100}` }}>
                            <div style={{ fontSize: 12, color: C.slate500, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, textTransform: 'uppercase', letterSpacing: '.8px' }}>
                                <MessageOutlined style={{ color: C.purple }} /> Nhận xét từ giáo viên
                            </div>
                            <div style={{ fontSize: 14, color: C.slate700, lineHeight: 1.8, background: C.slate50, padding: '14px 16px', borderRadius: 10 }}
                                dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(selectedSession.studentEvaluations?.[studentId] || `<span style='color:${C.slate400};font-style:italic'>Không có nhận xét cho buổi học này.</span>`) }} />
                        </div>
                        <div style={{ background: '#fff', padding: '14px 18px', borderRadius: 10, border: `1px solid ${C.slate100}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <div>
                                <div style={{ fontSize: 11, color: C.slate400, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.8px' }}>Giáo viên</div>
                                <div style={{ fontSize: 14, fontWeight: 700, color: C.slate800, marginTop: 3 }}>{selectedSession.teacherName || allUsers.find(user => user.key === selectedSession.teacherId)?.displayName}</div>
                            </div>
                            <div style={{ textAlign: 'right' }}>
                                <div style={{ fontSize: 11, color: C.slate400, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.8px' }}>Lớp</div>
                                <div style={{ fontSize: 14, fontWeight: 700, color: C.slate800, marginTop: 3 }}>{selectedSession.className}</div>
                            </div>
                        </div>
                    </Space>
                )}
            </Modal>
        </div>
    );
}

export default StudentDashboard;
