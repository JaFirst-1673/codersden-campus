import useExamScheduleClock from '../hooks/useExamScheduleClock';
import { enrolledDuring } from '../utils/studentStatus';
import { projectScore } from '../utils/gradebookProjects';
import { useGradebookProjects } from '../hooks/useGradebookProjects';
import { getGradeLabel, finalWeights, moduleGrade, savedGrade } from '../utils/reportGrades';
import { GradebookWorkDetail, PracticeGradebookHeader, PracticeWorkResults } from '../components/common/PracticeGradebook';
import { useSearchParams } from 'react-router-dom';
import { ClassDirectory, PeriodDirectory, GradebookNav } from '../components/common/GradebookDirectory';
import { subscribeDirectWork } from '../services/firebase/directWork';
import GradebookFilters from '../components/common/GradebookFilters';
import { LEARNER_ASSIGNMENTS } from '../services/firebase/assignmentAccess';
import { isStudentExempt } from '../utils/studentPause';
import ContentEmpty from '../components/common/ContentEmpty';
import { assignmentStatus, canListLearnerWork, examStatus, isPublishedExamResult } from '../utils/learnerWorkStatus';
import { learnerLessonsPath } from '../services/firebase/learnerLessons';
import { LEARNER_EXAMS, subscribeLearnerExamResults } from '../services/firebase/examAccess';
import { subscribeIn } from '../services/firebase/scopedSubscription';
import { assignedTo, workScore, attendanceSummary, orderedExams, scoreOnTen, workModule, gradeAverage as calcAvg, gradeRadar } from '../utils/gradebookScores';
import { GradebookTableSurface, ScorePill, getScoreStyle, gradebookColors as C } from '../components/common/GradebookPresentation';
import { Link } from 'react-router-dom';
/* --- File: src/pages/GradebookPage.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useDebounce } from '../hooks/useDebounce';
import { Typography, Spin, Alert, Table, Select, Space, Row, Col, Tag, Tooltip, Input, Button, Grid } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import {
    CheckCircleOutlined, StarFilled, ArrowUpOutlined, ArrowDownOutlined, MinusOutlined,
} from '@ant-design/icons';
import {
  BarChartOutlined, FileTextOutlined, ThunderboltOutlined, UserOutlined, TrophyOutlined, RiseOutlined,
  SearchOutlined, InfoCircleOutlined,
} from '../theme/outlinedIcons';
import { useAuth } from '../context/UserContext';
import { db } from '../firebaseConfig';
import { collection, query, where, getDocs, onSnapshot, documentId } from 'firebase/firestore';
import { filterActiveStudentIds, isStudentActiveInClass } from '../utils/studentStatus';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip, ResponsiveContainer, RadarChart,
  PolarGrid, PolarAngleAxis, Radar, PieChart, Pie, Cell, AreaChart, Area, Legend,
} from 'recharts';

const { Text } = Typography;
const { Option } = Select;
const { useBreakpoint } = Grid;
const EMPTY_RESULTS = [];

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const RANK_COLORS = ['#f59e0b', '#94a3b8', '#cd7c2f', C.indigo, C.indigo];

// ─── HELPERS ──────────────────────────────────────────────────────────────────

const attendanceRecord = (lesson, sid) => ({
    buoi: lesson.buoi, date: lesson.date,
    score: lesson.studentScores?.[sid] ?? null,
    attendance: lesson.studentAttendance?.[sid] ?? null,
});
const attendanceLabels = { present: 'Có mặt', late: 'Trễ', absent: 'Vắng', with_permission: 'Có phép', excused: 'Có phép' };
const displayScore = score => score == null ? null : Math.round((score + 1e-10) * 100) / 100;

function fillAttendance(row, records, final) {
    row.marks = {};
    for (const entry of records) {
        row['b' + entry.buoi] = entry.score;
        row.marks[entry.buoi] = attendanceLabels[entry.attendance];
    }
    if (final) {
        row.attendanceNote = 'Điểm đã chốt theo báo cáo học phần';
        return;
    }
    const { score, graded, absent, excused, missing } = attendanceSummary(records);
    row.rawAttendance = score;
    row.diemCC = displayScore(score);
    row.attendanceNote = missing && !graded ? `Còn ${missing} buổi chưa điểm danh. Chưa thể tính điểm chuyên cần.`
        : score == null ? 'Chưa có buổi học đã hoàn thành'
        : graded ? `Trung bình ${graded} buổi có điểm = ${row.diemCC}/10`
        : `Điểm gốc 10 · Vắng không phép ${absent} buổi (−${absent} điểm) · Có phép ${excused} buổi (−${excused * 0.5} điểm) · Còn ${row.diemCC}/10`;
}

// ─── GLOBAL CSS ───────────────────────────────────────────────────────────────


// ─── SHARED COMPONENTS ────────────────────────────────────────────────────────
const GradeTag = ({ score }) => {
    const label = getGradeLabel(score);
    const s = getScoreStyle(score);
    if (!label) return null;
    return <Tag className="lg-tag" style={{ borderRadius: 16, background: s.bg, color: s.text, border: `1px solid ${s.border}`, fontWeight: 700, fontSize: 11, margin: 0 }}>{label}</Tag>;
};

const StatTile = ({ icon, value, label, sub, color, bg, trend }) => (
    <div className="liquid-glass gb-stat">
        <div className="gb-stat-icon" style={{ background: bg }}>
            {React.cloneElement(icon, { style: { fontSize: 24, color } })}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: C.slate400, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>{label}</div>
            <div className="cu" style={{ fontSize: 26, fontWeight: 700, color, lineHeight: 1.1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                {value !== null && value !== undefined ? value : '—'}
            </div>
            {sub && <div style={{ fontSize: 11, color: C.slate400, fontWeight: 600, marginTop: 4 }}>{sub}</div>}
        </div>
        {trend !== undefined && trend !== null && (
            <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 3, fontSize: 12, fontWeight: 700, color: trend > 0 ? C.emerald : trend < 0 ? C.red : C.slate400 }}>
                {trend > 0 ? <ArrowUpOutlined /> : trend < 0 ? <ArrowDownOutlined /> : <MinusOutlined />}
                {Math.abs(trend).toFixed(1)}
            </div>
        )}
    </div>
);

const CustomTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="gb-tooltip">
            <div style={{ fontWeight: 700, marginBottom: 6, color: C.slate700 }}>{label}</div>
            {payload.map((p, i) => (
                <div key={i} style={{ color: p.color, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: p.color }} />
                    {p.name}: <strong>{p.value}</strong>
                </div>
            ))}
        </div>
    );
};

// ─── DISTRIBUTION MINI BAR ─────────────────────────────────────────────────────

// ─── ADMIN / TEACHER VIEW ─────────────────────────────────────────────────────
const AdminTeacherView = ({ userId, hasRole, allUsers }) => {
    const screens = useBreakpoint();
    const isMobile = !screens.md;

    const [loading, setLoading]             = useState(true);
    const [allClasses, setAllClasses]       = useState([]);
    const [allSubjects, setAllSubjects]     = useState([]);
    const [params,setParams] = useSearchParams();
    const selectedClassId = params.get('classId');
    const period = Number(params.get('hocPhan'));
    const selectedHocPhan = Number.isSafeInteger(period) && period > 0 ? period : null;
    const [classError,setClassError] = useState(false);
    const navigateTo = (id, hp) => setParams(prev => {
        const next = new URLSearchParams(prev);
        if (id) next.set('classId',id); else next.delete('classId');
        if (hp) next.set('hocPhan',hp); else next.delete('hocPhan');
        return next;
    });
    const [searchText, setSearchText]       = useState('');
    const debouncedSearch = useDebounce(searchText, 300);
    const [filterGrade, setFilterGrade]     = useState('all');
    // Mặc định ẩn HS Bảo lưu/Nghỉ học khỏi sổ điểm
    const [showInactive, setShowInactive]   = useState(false);
    const [lessonData, setLessonData]       = useState([]);
    const [submissionData, setSubmissionData] = useState([]);
    const [examResults, setExamResults] = useState(null);
    const [assignmentDefs, setAssignmentDefs] = useState([]);
    const [examDefs, setExamDefs]           = useState([]);
    const [baseLoad, setBaseLoad] = useState(null);
    const [retry, setRetry] = useState(0);
    const selectedClass = allClasses.find(c => c.key === selectedClassId);
    const practiceClass = selectedClass?.attendanceRequired === false;
    const moduleScope = practiceClass ? null : selectedHocPhan;
    const viewingGrades = Boolean(selectedClass && (practiceClass || selectedHocPhan));
    const projects = useGradebookProjects(viewingGrades && !practiceClass ? selectedClassId : null, moduleScope, null, retry);
    const projectMarks = projects.grades.get(moduleScope);
    const examScope = viewingGrades && !baseLoad?.frozen && baseLoad?.classId === selectedClassId && !baseLoad?.error && selectedClassId
        ? JSON.stringify([selectedClassId, moduleScope, examDefs
            .filter(e => e.classId === selectedClassId && (moduleScope === null || workModule(e, selectedClass) === moduleScope)).map(e => e.key).sort()])
        : null;
    const examResultData = examResults?.scope === examScope ? examResults?.rows || EMPTY_RESULTS : EMPTY_RESULTS;
    const tableLoading = selectedClassId && (baseLoad?.classId !== selectedClassId || (examScope && examResults?.scope !== examScope));
    const tableError = (baseLoad?.classId === selectedClassId && baseLoad?.error) ||
        Boolean(examScope && examResults?.scope === examScope && examResults.error);

    useEffect(() => {
        setFilterGrade('all');
        setSearchText('');
        setShowInactive(false);
    }, [selectedHocPhan, selectedClassId]);

    useEffect(() => {
        const fetch = async () => {
            try {
                setLoading(true);
                const classCollection = collection(db, 'classes');
                const classQueries = hasRole('admin') ? [classCollection] : [
                    query(classCollection, where('teacherId', '==', userId)), query(classCollection, where('teacherIds', 'array-contains', userId)),
                ];
                const [subjSnap, ...classSnapshots] = await Promise.all([getDocs(collection(db, 'subjects')), ...classQueries.map(getDocs)]);
                const classRecords = classSnapshots.flatMap(snapshot => snapshot.docs.map(d => ({ key: d.id, ...d.data() })));
                setAllClasses([...new Map(classRecords.map(c => [c.key, c])).values()]);
                setAllSubjects(subjSnap.docs.map(d => ({ key: d.id, ...d.data() })));
                setClassError(false);
            } catch { setClassError(true); }
            finally { setLoading(false); }
        };
        fetch();
    }, [userId, hasRole, retry]);

    useEffect(() => {
        setBaseLoad(null);
        if (!viewingGrades) return;
        const received = new Set();
        let failed = false;
        const done = setter => snapshot => {
            setter(snapshot.docs.map(record => ({ key: record.id, ...record.data() })));
            received.add(setter);
            if (received.size === (practiceClass ? 3 : 4) && !failed) setBaseLoad({ classId: selectedClassId });
        };
        const fail = () => { failed = true; setBaseLoad({ classId: selectedClassId, error: true }); };
        const stops = [];
        let listening = false;
        const startDetails = () => {
            if (listening) return;
            listening = true;
            for (const [table, setter] of [['assignments',setAssignmentDefs],['exams',setExamDefs],['submissions',setSubmissionData]]) {
                stops.push(onSnapshot(query(collection(db, table), where('classId', '==', selectedClassId)), done(setter), fail));
            }
        };
        if (practiceClass) {
            setLessonData([]);
            startDetails();
        } else {
            const lessons = query(collection(db,'lessons'), where('classId','==',selectedClassId), where('status','==','completed'));
            stops.push(onSnapshot(lessons, snap => {
                const period = snap.docs.map(d => d.data()).find(l => Number(l.buoi) === 12 && workModule(l,selectedClass) === moduleScope);
                const complete = period && selectedClass?.studentIds?.length && selectedClass.studentIds.every(id => {
                    const report = period.periodicStudentReports?.[id];
                    return savedGrade(report) && report.gradeSnapshot && !isStudentExempt(selectedClass,id,period);
                });
                done(setLessonData)(snap);
                if (complete && !listening) setBaseLoad({classId:selectedClassId,frozen:true});
                else startDetails();
            }, fail));
        }
        return () => stops.forEach(stop => stop());
    }, [selectedClassId, selectedClass, moduleScope, practiceClass, retry, viewingGrades]);

    useEffect(() => {
        if (!examScope) return;
        const [, , ids] = JSON.parse(examScope);
        // A teacher's rule evaluates permissions against each exam document.
        return subscribeIn('examResults', 'examId', ids, rows => setExamResults({ scope: examScope, rows }),
            () => setExamResults({ scope: examScope, error: true }), 1);
    }, [examScope, retry]);

    const gradebook = useMemo(() => {
        const cls = allClasses.find(c => c.key === selectedClassId);
        if (!cls || !viewingGrades) return { dataSource: [], stats: {}, pieData: [], chartData: [], lessonCols: [], hiddenInactiveCount: 0 };
        const subj = allSubjects.find(s => s.key === cls.subjectId);
        const totalLessonCols = practiceClass ? 0 : subj?.hocPhan?.[moduleScope - 1]?.buoiHoc?.length || 12;
        const inModule = row => row.classId === selectedClassId && (moduleScope === null || workModule(row, cls) === moduleScope);
        const relLessons = lessonData.filter(inModule);
        const relAsm = assignmentDefs.filter(inModule);
        const relExam = practiceClass ? examDefs.filter(inModule)
            : orderedExams(examDefs.filter(e => inModule(e) && e.status !== 'hidden' && !e.isHidden));
        const now = Date.now();

        // ── Lookup maps: O(1) thay vì O(n) find() bên trong loop ──────────────────
        const submissionMap = {};
        submissionData.forEach(s => { submissionMap[`${s.studentId}_${s.assignmentId}`] = s; });
        const examResultMap = {};
        examResultData.forEach(r => { examResultMap[`${r.studentId}_${r.examId}`] = r; });
        const userMap = {};
        allUsers.forEach(u => { userMap[u.key] = u; });

        const roster = (cls.studentIds || []).filter(sid => enrolledDuring(cls, sid, relLessons));
        const dataSource = roster.filter(sid => showInactive
            || cls.studentStatuses?.[sid]?.leave || isStudentActiveInClass(cls, sid)).map((sid, idx) => {
            const info = userMap[sid];
            const row = { key: sid, rank: idx + 1, name: info?.displayName || 'HS ẩn danh', avatar: info?.photoURL, email: info?.email };

            const lastLesson = relLessons.find(l => Number(l.buoi) === 12);
            const report = lastLesson && !isStudentExempt(cls, sid, lastLesson)
                ? lastLesson.periodicStudentReports?.[sid] : null;
            const final = savedGrade(report);
            row.frozen = Boolean(final);
            row.projectMark = final ? null : projectMarks?.get(sid);
            row.projectGrade = final ? final.capstone : projectScore(projects, moduleScope, sid);
            if (final) {
                row.diemCC = final.daily;
                row.weights = final.weights;
                row.diemBT = final.hasAsm === false ? null : final.avgAsm;
                row.diemKT = final.weights?.examTotal === 0 ? null : final.avgExam;
                const snapshot = report.gradeSnapshot;
                if (snapshot) {
                    fillAttendance(row, snapshot.dailyRecords, final);
                    const details = type => snapshot.gradeList.filter(g => g.type === type).map((g,i) => ({
                        work:{key:i, title:g.title, hocPhan:moduleScope, totalPoints:10},
                        score:g.score, status:g.score == null ? 'unknown' : 'graded'
                    }));
                    row.assignmentDetails = details('BTVN');
                    row.examDetails = details('Bài thi');
                    row.diemCuoi = Number(final.gpa10);
                    return row;
                }
            }
            fillAttendance(row, relLessons.filter(l => l.buoi > 0 && !isStudentExempt(cls, sid, l))
                .map(l => attendanceRecord(l, sid)), final);

            let assignmentTotal = 0, assignmentDone = 0;
            const asmScores = [];
            row.assignmentDetails = relAsm.map(def => {
                if ((!practiceClass && !assignedTo(def, sid)) || isStudentExempt(cls, sid, def, 'assignment')) {
                    return { work: def, status: 'exempt' };
                }
                const sub = submissionMap[`${sid}_${def.key}`];
                assignmentTotal++;
                if (['submitted', 'completed', 'graded'].includes(sub?.status)) assignmentDone++;
                const g = workScore(def, sub, 'assignment', now, !practiceClass);
                asmScores.push(scoreOnTen(g, def.totalPoints));
                return { work: def, score: g, status: assignmentStatus(def, sub, now) };
            });
            if (!final) row.diemBT = calcAvg(asmScores);
            row.assignmentProgress = `${assignmentDone}/${assignmentTotal}`;

            let examTotal = 0, examDone = 0;
            const examScores = [];
            row.examDetails = relExam.map(def => {
                if ((!practiceClass && !assignedTo(def, sid)) || isStudentExempt(cls, sid, def, 'exam')) {
                    return { work: def, status: 'exempt' };
                }
                const res = examResultMap[`${sid}_${def.key}`];
                examTotal++;
                if (['completed', 'graded'].includes(res?.status)) examDone++;
                const published = workScore(def, res, 'exam', now, !practiceClass);
                const sc = published;
                examScores.push(scoreOnTen(published, def.totalPoints));
                return { work: def, score: sc, status: examStatus(def, res, false, now) };
            });
            if (!final) row.diemKT = calcAvg(examScores);
            const projectAssigned = projects.loading || projects.error || projects.projects?.some(p => Number(p.hocPhan) === moduleScope);
            if (!final && !practiceClass && !projects.loading && !projects.error && (examScores.length || projectAssigned))
                row.weights = finalWeights(asmScores.length > 0, examScores.length > 0, projectAssigned);
            row.diemCuoi = moduleGrade(final, row.rawAttendance, asmScores, examScores, row.projectGrade, projectAssigned);
            row.examProgress = `${examDone}/${examTotal}`;

            return row;
        });

        // Sort by final score desc, add rank
        const sorted = [...dataSource].sort((a, b) => practiceClass ? a.name.localeCompare(b.name, 'vi') : (b.diemCuoi ?? -1) - (a.diemCuoi ?? -1) || (b.diemCC ?? 0) - (a.diemCC ?? 0));
        sorted.forEach((r, i) => { r.rank = i + 1; });

        // Stats
        const scored = sorted.filter(r => r.diemCuoi !== null);
        const gioi = scored.filter(r => r.diemCuoi >= 8).length;
        const kha  = scored.filter(r => r.diemCuoi >= 6.5 && r.diemCuoi < 8).length;
        const tb   = scored.filter(r => r.diemCuoi >= 5   && r.diemCuoi < 6.5).length;
        const yeu  = scored.filter(r => r.diemCuoi < 5).length;
        const avgClass = calcAvg(scored.map(r => r.diemCuoi));
        const topStudent = sorted[0];
        const botStudent = sorted[sorted.length - 1];

        const pieData = [
            { name: 'Giỏi', value: gioi,  color: C.excellent.bar },
            { name: 'Khá',  value: kha,   color: C.good.bar },
            { name: 'TB',   value: tb,    color: C.average.bar },
            { name: 'Yếu',  value: yeu,   color: C.poor.bar },
        ].filter(d => d.value > 0);

        const chartData = sorted.slice(0, 15).map(r => ({
            name: r.name.split(' ').pop(),
            'Chuyên cần': r.diemCC,
            'Bài tập':    r.diemBT,
            'Bài thi':    r.diemKT,
            'Đồ án': r.projectGrade,
            'Cuối HP':    r.diemCuoi,
        }));

        const lessonCols = Array.from({ length: totalLessonCols }, (_, i) => ({
            title: `B${i+1}`, dataIndex: `b${i+1}`, key: `b${i+1}`, width: 54, align: 'center',
            render: (s, row) => s == null && row.marks[i+1] ? row.marks[i+1] : <ScorePill score={s} />
        }));
        const hiddenInactiveCount = roster.length - filterActiveStudentIds(cls, roster, false).length;
        return { dataSource: sorted, stats: { avgClass, gioi, kha, tb, yeu, total: sorted.length, scored: scored.length, topStudent, botStudent }, pieData, chartData, lessonCols, hiddenInactiveCount };
    }, [projects, projectMarks, viewingGrades, selectedClassId, moduleScope, allClasses, allUsers, allSubjects, lessonData, submissionData, examResultData, assignmentDefs, examDefs, showInactive, practiceClass]);

    const filteredData = useMemo(() => {
        let data = gradebook.dataSource;
        if (debouncedSearch) data = data.filter(r => r.name.toLowerCase().includes(debouncedSearch.toLowerCase()));
        if (!practiceClass && filterGrade !== 'all') {
            const map = { gioi: [8, Infinity], kha: [6.5, 8], tb: [5, 6.5], yeu: [0, 5] };
            const [lo, hi] = map[filterGrade];
            data = data.filter(r => r.diemCuoi !== null && r.diemCuoi >= lo && r.diemCuoi < hi);
        }
        return data;
    }, [gradebook.dataSource, debouncedSearch, filterGrade, practiceClass]);

    const expandedRowRender = useCallback((record) => (
        <div className="gb-work-details">
            {!practiceClass && (
                <section className="gb-work-detail" aria-label="Điểm chuyên cần từng buổi">
                    <h3><CheckCircleOutlined />Điểm chuyên cần từng buổi</h3>
                    <p style={{ margin: '8px 16px', color: C.slate500 }}>{record.attendanceNote}</p>
                    {record.weights?.examTotal != null && <p style={{ margin: '8px 16px' }}>
                        Chuyên cần {record.weights.daily}% · Bài tập {record.weights.asm}% · Bài thi {record.weights.examTotal}% · Đồ án {record.weights.cap}%
                    </p>}
                    <Table className="cd-table-region gb-detail-table" columns={gradebook.lessonCols} dataSource={[record]} pagination={false} size="small" scroll={{ x: 'max-content' }} rowKey="key" />
                </section>
            )}
            <GradebookWorkDetail title="Bài tập" rows={record.assignmentDetails} showModule={!practiceClass} />
            <GradebookWorkDetail title="Bài thi" rows={record.examDetails} showModule={!practiceClass} exam />
        </div>
    ), [gradebook.lessonCols, practiceClass]);

    const examCount = practiceClass ? 0 : gradebook.dataSource.reduce((n, r) => Math.max(n, r.examDetails.length), 0);
    const mainColumns = useMemo(() => [
        {
            title: '#', dataIndex: 'rank', key: 'rank', width: 56, align: 'center', fixed: 'left',
            render: (rank, row) => row.diemCuoi == null ? "—" : (
                <div className="gb-rank" style={{ background: rank <= 3 ? `${RANK_COLORS[rank - 1]}20` : C.slate100, color: rank <= 3 ? RANK_COLORS[rank - 1] : C.slate400, margin: '0 auto' }}>
                    {rank <= 3 ? ["1","2","3"][rank - 1] : rank}
                </div>
            )
        },
        {
            title: 'Học viên', dataIndex: 'name', key: 'name', fixed: 'left', width: 210,
            render: (name, r) => (
                <Space size={10}>
                    <Avatar src={r.avatar} size={38} icon={<UserOutlined />}
                        style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: `linear-gradient(135deg, ${C.indigo} 0%, #8b5cf6 100%)`, flexShrink: 0, border: '2px solid #fff', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }} />
                    <div>
                        <div style={{ fontWeight: 700, color: C.slate900, fontSize: 14, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{name}</div>
                        {r.email && <div style={{ fontSize: 11, color: C.slate400 }} className="hide-sm">{r.email}</div>}
                    </div>
                </Space>
            )
        },
        {
            title: 'Chuyên cần', dataIndex: 'diemCC', key: 'cc', width: 120, align: 'center',
            sorter: (a, b) => (a.diemCC ?? -1) - (b.diemCC ?? -1),
            render: s => <ScorePill score={s} />
        },
        {
            title: 'Bài tập', dataIndex: 'diemBT', key: 'bt', width: 110, align: 'center',
            sorter: (a, b) => (a.diemBT ?? -1) - (b.diemBT ?? -1),
            render: s => <ScorePill score={s} />
        },
        ...Array.from({ length: examCount }, (_, index) => ({
            title: 'KT lần ' + (index + 1), key: 'exam' + index, width: 106, align: 'center',
            render: (_, row) => {
                const detail = row.examDetails[index];
                return <Tooltip title={detail?.work.title}><span><ScorePill score={displayScore(scoreOnTen(detail?.score, detail?.work.totalPoints))} /></span></Tooltip>;
            },
        })),
        {
            title: 'TB bài thi', dataIndex: 'diemKT', key: 'kt', width: 110, align: 'center',
            sorter: (a, b) => (a.diemKT ?? -1) - (b.diemKT ?? -1),
            render: s => <ScorePill score={s} />
        },
        {
            title: 'Đồ án', dataIndex: 'projectGrade', width: 110, align: 'center',
            render: (score, row) => (
                <Tooltip title={row.projectMark?.source}>
                    <span>
                        <ScorePill score={score} />
                    </span>
                </Tooltip>
            )
        },
        {
            title: 'Học lực',   dataIndex: 'diemCuoi', key: 'grade', width: 100, align: 'center',
            render: s => <GradeTag score={s} />
        },
        {
            title: 'Điểm cuối HP', dataIndex: 'diemCuoi', key: 'final', width: 140, fixed: 'right', align: 'center',
            sorter: (a, b) => (a.diemCuoi ?? -1) - (b.diemCuoi ?? -1),
            render: (s, row) => <div><ScorePill score={s} bold />
                {s != null && <div style={{fontSize:11,color:C.slate500}}>{row.frozen ? 'Đã chốt' : 'Tạm tính'}</div>}
            </div>
        },
    ], [examCount]);

    const practiceColumns = [
        { ...mainColumns.find(column => column.key === 'name'), fixed: undefined, width: '24%' },
        { title: 'Bài tập đã nộp', dataIndex: 'assignmentProgress', align: 'center', width: '17%' },
        { ...mainColumns.find(column => column.key === 'bt'), title: 'TB bài tập', width: '16%' },
        { title: 'Bài thi đã nộp', dataIndex: 'examProgress', align: 'center', width: '17%' },
        { ...mainColumns.find(column => column.key === 'kt'), title: 'TB bài thi đã công bố', width: '21%' },
    ];
    const { stats } = gradebook;

    return (
        <div className="gb-root lg-bg-aurora" style={{ padding: isMobile ? '12px' : '24px 28px' }}>

            {loading ? <Spin tip="Đang tải lớp học"><div style={{height:150}}/></Spin>
              : classError ? <Alert type="error" message="Chưa tải được danh sách lớp" action={<Button onClick={()=>setRetry(n=>n+1)}>Thử lại</Button>}/>
              : !selectedClass ? <>
                {selectedClassId && <Alert type="warning" message="Lớp này không có trong danh sách của bạn."/>}
                <ClassDirectory classes={allClasses} subjects={allSubjects} select={id=>navigateTo(id)}/>
              </> : <>
            <GradebookNav cls={selectedClass} period={moduleScope} home={()=>navigateTo()}
                back={()=>navigateTo(moduleScope ? selectedClassId : null)}/>
            {!viewingGrades ? <PeriodDirectory key={selectedClassId} cls={selectedClass}
                subject={allSubjects.find(s=>s.key===selectedClass.subjectId)} select={hp=>navigateTo(selectedClassId,hp)}/> : <>
            <GradebookFilters title="Bảng điểm học viên">
                    {selectedClassId && (
                        <>
                            <Input prefix={<SearchOutlined style={{ color: C.slate400 }} />} placeholder="Tìm học viên..." value={searchText}
                                onChange={e => setSearchText(e.target.value)} allowClear
                                style={{ width: isMobile ? '100%' : 200, borderRadius: 10, border: `1.5px solid ${C.slate200}` }} />
                            {!practiceClass && <Select aria-label="Xếp loại" value={filterGrade} onChange={setFilterGrade} style={{ width: 140 }} size="middle" dropdownStyle={{ borderRadius: 12 }}>
                                <Option value="all">Tất cả</Option>
                                <Option value="gioi"> Giỏi (≥8)</Option>
                                <Option value="kha"> Khá (≥6.5)</Option>
                                <Option value="tb"> TB (≥5)</Option>
                                <Option value="yeu"> Yếu (&lt;5)</Option>
                            </Select>}
                            {gradebook.hiddenInactiveCount > 0 && (
                                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: C.slate500, cursor: 'pointer', userSelect: 'none' }}>
                                    <input type="checkbox" checked={showInactive} onChange={e => setShowInactive(e.target.checked)} style={{ cursor: 'pointer' }} />
                                    Hiện cả {gradebook.hiddenInactiveCount} HS Bảo lưu/Nghỉ học
                                </label>
                            )}
                        </>
                    )}
                    <div style={{ flex: 1 }} />
                    {selectedClassId && gradebook.dataSource.length > 0 && (
                        <div style={{ fontSize: 12, color: C.slate400, fontWeight: 600 }}>
                            Hiển thị {filteredData.length}/{gradebook.dataSource.length} học viên
                        </div>
                    )}
            </GradebookFilters>

            {projects.error && <Alert type="warning" showIcon message="Chưa tải được điểm đồ án."
                action={<Button onClick={() => setRetry(n => n + 1)}>Thử lại</Button>} />}
            <Spin spinning={Boolean((tableLoading || projects.loading) && !tableError)}>
                {tableError ? <Alert type="error" showIcon message="Chưa tải được đầy đủ bảng điểm."
                    action={<Button size="small" onClick={() => { setExamResults(null); setRetry(n => n + 1); }}>Thử lại</Button>} /> : tableLoading ? (
                    <div className="lg-bg-aurora" style={{ padding: '24px' }}>
                        {/* Skeleton stat cards */}
                        <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
                            {[1, 2, 3, 4, 5].map(i => (
                                <Col key={i} xs={12} sm={8} md={6} lg="auto" style={{ flex: '1 1 0' }}>
                                    <div className="liquid-glass" style={{ borderRadius: 16, padding: '22px 24px', height: 96 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                                            <div style={{ width: 52, height: 52, borderRadius: 10, background: C.slate100, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                            <div style={{ flex: 1 }}>
                                                <div style={{ width: '60%', height: 10, borderRadius: 6, background: C.slate100, marginBottom: 8, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                                <div style={{ width: '40%', height: 22, borderRadius: 8, background: C.slate100, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                            </div>
                                        </div>
                                    </div>
                                </Col>
                            ))}
                        </Row>
                        {/* Skeleton chart cards */}
                        <Row gutter={[14, 14]} style={{ marginBottom: 16 }}>
                            <Col xs={24} lg={16}>
                                <div className="liquid-glass" style={{ borderRadius: 16, padding: '20px 24px', height: 300 }}>
                                    <div style={{ width: '30%', height: 14, borderRadius: 8, background: C.slate100, marginBottom: 20, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                    <div style={{ height: 230, display: 'flex', alignItems: 'flex-end', gap: 8, padding: '0 8px' }}>
                                        {[40, 60, 45, 70, 55, 80, 65, 50, 75, 60, 85, 70].map((h, i) => (
                                            <div key={i} style={{ flex: 1, height: `${h}%`, borderRadius: '6px 6px 0 0', background: C.slate100, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                        ))}
                                    </div>
                                </div>
                            </Col>
                            <Col xs={24} lg={8}>
                                <div className="liquid-glass" style={{ borderRadius: 16, padding: '20px 24px', height: '100%', minHeight: 300 }}>
                                    <div style={{ width: '50%', height: 14, borderRadius: 8, background: C.slate100, marginBottom: 20, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                    <div style={{ width: 140, height: 140, borderRadius: '50%', background: C.slate100, margin: '0 auto', animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                </div>
                            </Col>
                        </Row>
                        {/* Skeleton table */}
                        <div className="liquid-glass" style={{ borderRadius: 16, overflow: 'hidden', padding: '20px' }}>
                            {[1, 2, 3, 4, 5].map(i => (
                                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 0', borderBottom: `1px solid ${C.slate100}` }}>
                                    <div style={{ width: 28, height: 28, borderRadius: '50%', background: C.slate100, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                    <div style={{ width: 38, height: 38, borderRadius: 10, background: C.slate100, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                    <div style={{ flex: 1 }}>
                                        <div style={{ width: '50%', height: 12, borderRadius: 6, background: C.slate100, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                        <div style={{ width: '30%', height: 10, borderRadius: 6, background: C.slate100, marginTop: 6, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                    </div>
                                    {[52, 52, 52, 52, 52].map((w, j) => (
                                        <div key={j} style={{ width: w, height: 28, borderRadius: 16, background: C.slate100, animation: 'shimmer 1.5s infinite', backgroundImage: 'linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%)', backgroundSize: '200% 100%' }} />
                                    ))}
                                </div>
                            ))}
                        </div>
                    </div>
                ) : practiceClass ? (
                    <div className="gb-practice">
                        <PracticeGradebookHeader className={selectedClass.className} metrics={[
                            { label: 'Học viên', value: stats.total },
                            { label: 'TB bài tập', value: calcAvg(gradebook.dataSource.map(row => row.diemBT)), detail: 'Trên thang 10', kind: 'assignment' },
                            { label: 'TB bài thi đã công bố', value: calcAvg(gradebook.dataSource.map(row => row.diemKT)), detail: 'Trên thang 10', kind: 'exam' },
                        ]} />
                        <GradebookTableSurface title="Kết quả theo học viên" hint="Mở từng dòng để xem điểm từng bài">
                            <Table className="gb-table gb-table--work-details" rowKey="key" dataSource={filteredData} columns={practiceColumns}
                                scroll={{ x: 630 }} expandable={{ expandedRowRender }} pagination={{ pageSize: 15 }}
                                locale={{ emptyText: <ContentEmpty compact description="Không tìm thấy học viên" /> }} />
                        </GradebookTableSurface>
                    </div>
                ) : (
                    <>
                        {/* ── STATS ROW ── */}
                        <Row gutter={[12, 12]} style={{ marginBottom: 16 }} className="fu fu3">
                            {[
                                { icon: <TrophyOutlined />, value: stats.avgClass ?? '—', label: 'Điểm TB lớp', sub: `${stats.scored}/${stats.total} học viên đủ điểm`, color: C.indigo, bg: C.indigoBg },
                                { icon: <StarFilled />,    value: `${stats.gioi}`, label: 'Học sinh Giỏi', sub: `${stats.scored ? Math.round(stats.gioi/stats.scored*100) : 0}%`, color: C.excellent.bar, bg: C.excellent.bg },
                                { icon: <RiseOutlined />,  value: `${stats.kha}`,  label: 'Học sinh Khá',  sub: `${stats.scored ? Math.round(stats.kha/stats.scored*100) : 0}%`, color: C.good.bar, bg: C.good.bg },
                                { icon: <CheckCircleOutlined />, value: `${stats.tb}`,  label: 'Trung bình', sub: `${stats.scored ? Math.round(stats.tb/stats.scored*100) : 0}%`, color: C.average.bar, bg: C.average.bg },
                                { icon: <InfoCircleOutlined />,  value: `${stats.yeu}`, label: 'Học sinh Yếu', sub: `${stats.scored ? Math.round(stats.yeu/stats.scored*100) : 0}%`, color: C.poor.bar, bg: C.poor.bg },
                            ].map((s, i) => (
                                <Col key={i} xs={12} sm={8} md={6} lg={isMobile ? 12 : 'auto'} style={{ flex: '1 1 0' }}>
                                    <StatTile {...s} />
                                </Col>
                            ))}
                        </Row>

                        {/* ── CHARTS ROW ── */}
                        {gradebook.chartData.length > 0 && (
                            <Row gutter={[14, 14]} style={{ marginBottom: 16 }} className="fu fu4">
                                {/* Bar chart */}
                                <Col xs={24} lg={16}>
                                    <div className="liquid-glass" style={{ borderRadius: 16, padding: '20px 24px' }}>
                                        <div style={{ fontWeight: 700, fontSize: 15, color: C.slate900, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <BarChartOutlined style={{ color: C.indigo }} />Phổ điểm lớp
                                            <span style={{ fontSize: 12, color: C.slate400, fontWeight: 500, marginLeft: 4 }}>(top {Math.min(15, gradebook.chartData.length)})</span>
                                        </div>
                                        <ResponsiveContainer width="100%" height={230}>
                                            <BarChart data={gradebook.chartData} margin={{ top: 0, right: 10, left: -20, bottom: 0 }}>
                                                <defs>
                                                    <linearGradient id="gCC" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.blue} stopOpacity={0.9} /><stop offset="100%" stopColor={C.blue} stopOpacity={0.5} /></linearGradient>
                                                    <linearGradient id="gBT" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.emerald} stopOpacity={0.9} /><stop offset="100%" stopColor={C.emerald} stopOpacity={0.5} /></linearGradient>
                                                    <linearGradient id="gKT" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.indigo} stopOpacity={0.9} /><stop offset="100%" stopColor={C.indigo} stopOpacity={0.5} /></linearGradient>
                                                </defs>
                                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e8edf3" />
                                                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: C.slate400, fontSize: 11, fontWeight: 600 }} />
                                                <YAxis domain={[0, 10]} axisLine={false} tickLine={false} tick={{ fill: C.slate400, fontSize: 11, fontWeight: 600 }} />
                                                <ReTooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(99,102,241,0.04)' }} />
                                                <Legend wrapperStyle={{ fontSize: 12, fontWeight: 700, paddingTop: 12 }} />
                                                <Bar dataKey="Chuyên cần" fill="url(#gCC)" radius={[5,5,0,0]} barSize={isMobile ? 8 : 14} />
                                                <Bar dataKey="Bài tập"    fill="url(#gBT)" radius={[5,5,0,0]} barSize={isMobile ? 8 : 14} />
                                                <Bar dataKey="Bài thi"    fill="url(#gKT)" radius={[5,5,0,0]} barSize={isMobile ? 8 : 14} />
                                                <Bar dataKey="Đồ án" fill="#ef9c37" radius={[5,5,0,0]} barSize={isMobile ? 8 : 14} />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </Col>
                                {/* Pie chart */}
                                <Col xs={24} lg={8}>
                                    <div className="liquid-glass" style={{ borderRadius: 16, padding: '20px 24px', height: '100%', display: 'flex', flexDirection: 'column' }}>
                                        <div style={{ fontWeight: 700, fontSize: 15, color: C.slate900, marginBottom: 8 }}>Phân loại học lực</div>
                                        {gradebook.pieData.length > 0 ? (
                                            <>
                                                <ResponsiveContainer width="100%" height={160}>
                                                    <PieChart>
                                                        <Pie data={gradebook.pieData} cx="50%" cy="50%" innerRadius={48} outerRadius={70} paddingAngle={4} dataKey="value" stroke="none">
                                                            {gradebook.pieData.map((e, i) => <Cell key={i} fill={e.color} />)}
                                                        </Pie>
                                                        <ReTooltip content={<CustomTooltip />} />
                                                    </PieChart>
                                                </ResponsiveContainer>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }}>
                                                    {gradebook.pieData.map((d, i) => (
                                                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                                                                <div style={{ width: 10, height: 10, borderRadius: '50%', background: d.color }} />
                                                                <span style={{ fontSize: 13, color: C.slate600, fontWeight: 600 }}>{d.name}</span>
                                                            </div>
                                                            <span style={{ fontWeight: 700, fontSize: 14, color: C.slate900, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                                                                {d.value} <span style={{ fontSize: 10, color: C.slate400 }}>({stats.scored ? Math.round(d.value / stats.scored * 100) : 0}%)</span>
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </>
                                        ) : <ContentEmpty description="Chưa có điểm" style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }} />}
                                    </div>
                                </Col>
                            </Row>
                        )}

                        {/* ── MAIN TABLE ── */}
                        <GradebookTableSurface title="Bảng điểm học viên" hint="Chuyên cần 5% · Bài tập 15% · Kiểm tra 40% · Đồ án 40%. Nếu không giao bài tập, đồ án chiếm 55%. Nếu chỉ có thi hoặc đồ án, mục đó nhận phần tỷ trọng còn lại."
                            action={<span className="gb-table-order">Sắp xếp: điểm cao nhất ↑</span>}>
                            <Table
                                className="gb-table gb-scroll gb-table--work-details"
                                columns={mainColumns}
                                dataSource={filteredData}
                                pagination={{ pageSize: 15, position: ['bottomCenter'], showSizeChanger: false, showTotal: t => <Text style={{ color: C.slate500 }}>Tổng {t} học viên</Text> }}
                                scroll={{ x: 1090 + examCount * 106 }}
                                expandable={{ expandedRowRender, rowExpandable: () => true }}
                                rowKey="key"
                                locale={{ emptyText: <ContentEmpty description={<span style={{ fontWeight: 600, color: C.slate500 }}>Không tìm thấy học viên</span>} style={{ padding: '40px 0' }} /> }}
                            />
                        </GradebookTableSurface>
                    </>
                )}
            </Spin>
            </>}
            </>}
        </div>
    );
};

// ─── STUDENT / PARENT VIEW ────────────────────────────────────────────────────
const StudentParentView = ({ studentId, allUsers, isParent }) => {
    const screens = useBreakpoint();
    const isMobile = !screens.md;

    const [loading, setLoading]             = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [retry, setRetry] = useState(0);
    const [allMyClasses, setAllMyClasses]   = useState([]);
    const [allMySubjects, setAllMySubjects] = useState([]);
    const [allMyLessons, setAllMyLessons]   = useState([]);
    const [allMySubmissions, setAllMySubmissions] = useState([]);
    const [allMyExams, setAllMyExams]       = useState([]);
    const [allMyAsmDefs, setAllMyAsmDefs]   = useState([]);
    const [allMyExamDefs, setAllMyExamDefs] = useState([]);
    const [directAssignments, setDirectAssignments] = useState([]);
    const [directExams, setDirectExams] = useState([]);
    const [selectedClass, setSelectedClass] = useState(null);

    const studentInfo = allUsers?.find(u => u.key === studentId);

    const practiceClass = selectedClass?.attendanceRequired === false;
    const projects = useGradebookProjects(practiceClass || !studentId ? null : selectedClass?.key, null, studentId, retry);
    const { allClasses } = useAuth();
    useEffect(() => {
        const classes = allClasses.filter(c => c.studentIds?.includes(studentId));
        setAllMyClasses(classes);
        setSelectedClass(previous => classes.find(c => c.key === previous?.key) || classes[0] || null);
    }, [allClasses, studentId]);
    useEffect(() => {
        setAllMySubjects([]); setAllMyLessons([]); setAllMySubmissions([]);
        setAllMyExams([]); setAllMyAsmDefs([]); setAllMyExamDefs([]);
        setDirectAssignments([]); setDirectExams([]);
        if (!studentId) { setLoading(false); return; }
        setLoading(true);
        setLoadError(false);
        const classId = selectedClass?.key;
        const classIds = classId ? [classId] : [];
        const received = new Set();
        const done = setter => rows => {
            setter(rows);
            received.add(setter);
            if (received.size === 8) { setLoading(false); setLoadError(false); }
        };
        const fail = setter => () => { received.delete(setter); setLoading(false); setLoadError(true); };
        const stops = [
            subscribeIn('subjects', documentId(), [selectedClass?.subjectId], done(setAllMySubjects), fail(setAllMySubjects)),
            subscribeIn(learnerLessonsPath(studentId), 'classId', practiceClass ? [] : classIds, done(setAllMyLessons), fail(setAllMyLessons)),
            subscribeIn(LEARNER_ASSIGNMENTS, 'classId', classIds, done(setAllMyAsmDefs), fail(setAllMyAsmDefs)),
            subscribeIn(LEARNER_EXAMS, 'classId', classIds, done(setAllMyExamDefs), fail(setAllMyExamDefs)),
            subscribeDirectWork(LEARNER_ASSIGNMENTS, studentId, done(setDirectAssignments), fail(setDirectAssignments)),
            subscribeDirectWork(LEARNER_EXAMS, studentId, done(setDirectExams), fail(setDirectExams)),
            onSnapshot(query(collection(db, 'submissions'), where('studentId', '==', studentId)),
                snap => done(setAllMySubmissions)(snap.docs.map(d => ({ ...d.data(), key: d.id }))), fail(setAllMySubmissions)),
            subscribeLearnerExamResults(studentId, isParent, done(setAllMyExams), fail(setAllMyExams), !practiceClass),
        ];
        return () => stops.forEach(stop => stop());
    }, [studentId, isParent, selectedClass?.key, selectedClass?.subjectId, practiceClass, retry]);

    const directResults = useMemo(() => {
        const assignmentResults = new Map(allMySubmissions.filter(row => row.status === 'graded').map(row => [row.assignmentId, row]));
        const examResults = new Map(allMyExams.filter(isPublishedExamResult).map(row => [row.examId, row]));
        return [
            ...directAssignments.map(work => ({ work, kind: 'Bài tập', path: '/assignments', score: assignmentResults.get(work.key)?.grade })),
            ...directExams.map(work => {
                const result = examResults.get(work.key);
                return { work, kind: 'Bài thi', path: '/exams', score: result?.score ?? result?.totalScore };
            }),
        ].map(row => ({ ...row, title: row.work.title || row.kind }))
            .sort((a, b) => a.title.localeCompare(b.title, 'vi'));
    }, [allMySubmissions, allMyExams, directAssignments, directExams]);

    const practiceWork = useMemo(() => practiceClass ? [...allMyAsmDefs, ...allMyExamDefs] : [],
        [practiceClass, allMyAsmDefs, allMyExamDefs]);
    const practiceSubmissions = useMemo(() => new Map(allMySubmissions.map(row => [row.assignmentId, row])), [allMySubmissions]);
    const practiceNow = useExamScheduleClock(practiceWork, practiceSubmissions);
    const practiceResults = useMemo(() => {
        if (!practiceClass) return [];
        const assignments = practiceSubmissions;
        const exams = new Map(allMyExams.map(result => [result.examId, result]));
        return [
            ...allMyAsmDefs.filter(work => !isStudentExempt(selectedClass, studentId, work, 'assignment')).map(work => {
                const result = assignments.get(work.key);
                if (!canListLearnerWork(work, result, practiceNow)) return null;
                const status = assignmentStatus(work, result, practiceNow);
                return { work, title: work.title || 'Bài tập', path: '/assignments', status,
                    score: status === 'graded' ? result.grade : undefined };
            }),
            ...allMyExamDefs.filter(work => !isStudentExempt(selectedClass, studentId, work, 'exam')).map(work => {
                const result = exams.get(work.key);
                if (!canListLearnerWork(work, result, practiceNow, true)) return null;
                return { work, title: work.title || 'Bài thi', path: '/exams',
                    status: result?.status === 'completed' ? 'awaitingPublication' : examStatus(work, result, isParent, practiceNow),
                    score: isPublishedExamResult(result) ? result.score ?? result.totalScore : undefined };
            }),
        ].filter(Boolean).sort((a, b) => a.title.localeCompare(b.title, 'vi', { numeric: true }));
    }, [practiceClass, selectedClass, studentId, isParent, practiceNow, practiceSubmissions, allMyExams, allMyAsmDefs, allMyExamDefs]);
    const practiceAssignments = practiceResults.filter(row => row.path === '/assignments');
    const practiceExams = practiceResults.filter(row => row.path === '/exams');
    const practiceAverage = rows => calcAvg(rows.map(row => scoreOnTen(row.score, row.work.totalPoints)));

    const gradeData = useMemo(() => {
        if (!selectedClass || practiceClass) return [];
        const subj = allMySubjects.find(s => s.key === selectedClass.subjectId);
        const moduleOf = row => workModule(row, selectedClass);
        const assignmentResults = new Map(allMySubmissions.map(s => [s.assignmentId, s]));
        const examResults = new Map(allMyExams.map(e => [e.examId, e]));
        const moduleNumbers = [...new Set([...allMyLessons, ...allMyAsmDefs, ...allMyExamDefs].map(moduleOf).concat([...projects.grades.keys()]))].sort((a, b) => a - b);
        return moduleNumbers.filter(hp => enrolledDuring(selectedClass, studentId,
            allMyLessons.filter(l => l.classId === selectedClass.key && moduleOf(l) === hp))).map(hocPhan => {
            const hp = subj?.hocPhan?.[hocPhan - 1];
            const inModule = (row, kind) => row.classId === selectedClass.key && moduleOf(row) === hocPhan
                && !isStudentExempt(selectedClass, studentId, row, kind);
            const relLessons = allMyLessons.filter(l => l.status === 'completed' && l.buoi > 0 && inModule(l));
            const relAsm = allMyAsmDefs.filter(a => assignedTo(a, studentId) && inModule(a, 'assignment'));
            const relExam = orderedExams(allMyExamDefs.filter(e => e.classId === selectedClass.key && moduleOf(e) === hocPhan && assignedTo(e, studentId)));
            const final = savedGrade(relLessons.find(l => Number(l.buoi) === 12)?.periodicStudentReports?.[studentId]);
            const snapshot = relLessons.find(l => Number(l.buoi) === 12)?.periodicStudentReports?.[studentId]?.gradeSnapshot;
            const projectGrade = final ? final.capstone : projectScore(projects, hocPhan, studentId);
            if (final && snapshot) return {
                key:hocPhan, hocPhan, frozen:true, label:hp?.tenHocPhan || 'Học phần ' + hocPhan,
                diemCC:final.daily, diemBT:final.hasAsm === false ? null : final.avgAsm, diemKT:final.weights?.examTotal === 0 ? null : final.avgExam, projectGrade,
                diemCuoi:Number(final.gpa10), lessonDetails:snapshot.dailyRecords,
                examScores:snapshot.gradeList.filter(g => g.type === 'Bài thi').map(g => g.score),
            };
            const lessonDetails = relLessons.map(l => attendanceRecord(l, studentId)).sort((a,b) => a.buoi - b.buoi);
            const attendance = attendanceSummary(lessonDetails).score;
            const diemCC = displayScore(attendance);
            const asmScores = relAsm.map(def => scoreOnTen(workScore(def, assignmentResults.get(def.key), 'assignment'), def.totalPoints));
            const diemBT = calcAvg(asmScores);
            const examScores = relExam.map(def => {
                if (isStudentExempt(selectedClass, studentId, def, 'exam')) return null;
                const result = examResults.get(def.key);
                return scoreOnTen(workScore(def, result, 'exam'), def.totalPoints);
            });
            const diemKT = calcAvg(examScores);
            const requiredExams = examScores.filter((_, i) => !isStudentExempt(selectedClass, studentId, relExam[i], 'exam'));
            const diemCuoi = moduleGrade(final, attendance, asmScores, requiredExams, projectGrade,
                projects.loading || projects.error || projects.projects?.some(p => Number(p.hocPhan) === hocPhan));
            return { key: hocPhan, hocPhan, frozen:Boolean(final), label: hp?.tenHocPhan || `Học phần ${hocPhan}`, diemCC: final?.daily ?? diemCC, diemBT: final?.avgAsm ?? diemBT, diemKT: final?.avgExam ?? diemKT, diemCuoi, projectGrade, lessonDetails, examScores };
        });
    }, [projects, selectedClass, practiceClass, allMySubjects, allMyLessons, allMySubmissions, allMyExams, allMyAsmDefs, allMyExamDefs, studentId]);

    const overallStats = useMemo(() => {
        if (!gradeData.length) return null;
        const cc   = calcAvg(gradeData.map(d => d.diemCC).filter(Number.isFinite));
        const bt   = calcAvg(gradeData.map(d => d.diemBT).filter(Number.isFinite));
        const kt   = calcAvg(gradeData.map(d => d.diemKT).filter(Number.isFinite));
        const best = gradeData.filter(h => Number.isFinite(h.diemCuoi))
            .reduce((top, h) => !top || h.diemCuoi > top.diemCuoi ? h : top, null);
        const radarData = gradeRadar(cc, bt, kt, calcAvg(gradeData.map(d => d.projectGrade)));
        return { cc, bt, kt, best, radarData };
    }, [gradeData]);

    const areaData = useMemo(() => {
        const allLessons = gradeData.flatMap(hp => hp.lessonDetails.map(l => ({ ...l, hp: hp.label }))).sort((a, b) => a.buoi - b.buoi);
        return allLessons.map((l, i) => ({ name: `B${l.buoi}`, điểm: l.score ?? null, idx: i })).filter(d => d.điểm !== null);
    }, [gradeData]);

    return (
        <div className="gb-root lg-bg-aurora" style={{ padding: isMobile ? '12px' : '24px 28px' }}>

            {/* ── PROFILE HEADER ── */}
            <div className="cd-learner-identity fu fu1" style={{ marginBottom: 20 }}>
                <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0',
                    background: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 50%, #1e1b4b 100%)',
                    borderRadius: 16, padding: isMobile ? '20px' : '28px 32px',
                    position: 'relative', overflow: 'hidden',
                    boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))",
                }}>
                    <div style={{ position: 'absolute', top: -50, right: -50, width: 250, height: 250, borderRadius: '50%', background: 'rgba(99,102,241,0.1)' }} />
                    <Row align="middle" gutter={[20, 16]}>
                        <Col>
                            <Avatar size={isMobile ? 52 : 72} src={studentInfo?.photoURL} icon={<UserOutlined />}
                                style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)', border: '3px solid rgba(148,163,184,0.3)', boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }} />
                        </Col>
                        <Col flex="1">
                            <div style={{ fontSize: isMobile ? 20 : 26, fontWeight: 700, color: "var(--page-ink, #1e293b)", letterSpacing: '-0.3px', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                                Hồ Sơ Học Tập
                            </div>
                            <div style={{ color: "var(--page-muted, #475569)", fontSize: 13, marginTop: 3 }}>
                                {[studentInfo?.displayName, studentInfo?.email].filter(Boolean).join(' · ')}
                            </div>
                        </Col>
                        {overallStats?.best?.diemCuoi != null && (
                            <Col className="hide-xs">
                                <div style={{ textAlign: 'right' }}>
                                    <div style={{ fontSize: 11, color: "var(--page-muted, #475569)", fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>HP tốt nhất</div>
                                    <Tag style={{ borderRadius: 16, background: 'rgba(16,185,129,0.2)', color: '#6ee7b7', border: '1px solid rgba(16,185,129,0.3)', fontWeight: 700, fontSize: 13 }}>
                                        {overallStats.best.label}: {overallStats.best.diemCuoi}đ
                                    </Tag>
                                </div>
                            </Col>
                        )}
                    </Row>
                </div>
            </div>

            {/* ── CLASS SELECTOR ── */}
            {allMyClasses.length > 1 && (
                <div className="cd-control-panel liquid-glass gb-filter fu fu2" style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Text style={{ fontWeight: 700, color: C.slate600, whiteSpace: 'nowrap' }}>Lớp học:</Text>
                    <Select value={selectedClass?.key} onChange={(v) => setSelectedClass(allMyClasses.find(c => c.key === v))} style={{ flex: 1 }} size="large">
                        {allMyClasses.map(c => <Option key={c.key} value={c.key}>{c.className}</Option>)}
                    </Select>
                </div>
            )}

            {!loading && !loadError && directResults.length > 0 && (
                <div className="gb-direct-section">
                    <GradebookTableSurface title="Kết quả giao riêng">
                        <ul className="gb-direct-results">
                            {directResults.map(({ work, title, kind, path, score }) => (
                                <li key={`${path}:${work.key}`}>
                                    <div><small>{kind}</small><Link to={`${path}?work=${encodeURIComponent(work.key)}`}>{title}</Link></div>
                                    <span>{Number.isFinite(score) ? <ScorePill score={score} total={work.totalPoints} /> : 'Chưa có điểm'}</span>
                                </li>
                            ))}
                        </ul>
                    </GradebookTableSurface>
                </div>
            )}
            {projects.error && <Alert type="warning" showIcon message="Chưa tải được điểm đồ án."
                action={<Button onClick={() => setRetry(n => n + 1)}>Thử lại</Button>} />}
            <Spin spinning={loading || projects.loading}>
                {loadError ? <Alert type="error" showIcon message="Chưa tải được đầy đủ bảng điểm."
                    action={<Button size="small" onClick={() => setRetry(n => n + 1)}>Thử lại</Button>} /> : loading
                    ? <div role="status" style={{ padding: '64px 16px', textAlign: 'center' }}>Đang tải bảng điểm…</div> : practiceClass ? (
                    <div className="gb-practice">
                        <PracticeGradebookHeader className={selectedClass.className} metrics={[
                            { label: 'TB bài tập', value: practiceAverage(practiceAssignments), detail: 'Trên thang 10', kind: 'assignment' },
                            { label: 'TB bài thi đã công bố', value: practiceAverage(practiceExams), detail: 'Trên thang 10', kind: 'exam' },
                        ]} />
                        <div className="gb-practice-work">
                            <PracticeWorkResults rows={practiceAssignments} title="Kết quả bài tập" emptyText="Chưa có bài tập được giao" />
                            <PracticeWorkResults rows={practiceExams} title="Kết quả bài thi" emptyText="Chưa có bài thi được giao" />
                        </div>
                    </div>
                ) : gradeData.length === 0 ? (!selectedClass && directResults.length ? null : (
                    <div className="liquid-glass" style={{ padding: '60px 20px', textAlign: 'center', borderRadius: 16 }}>
                        <div style={{ fontSize: 48, marginBottom: 12, opacity: 0.2 }}></div>
                        <Text style={{ color: C.slate500, fontSize: 15, fontWeight: 600 }}>
                            {directResults.length ? 'Chưa có điểm theo lớp.' : 'Chưa có dữ liệu điểm số nào.'}
                        </Text>
                    </div>
                )) : (
                    <>
                        {/* ── STAT TILES ── */}
                        {overallStats && (
                            <Row gutter={[12, 12]} style={{ marginBottom: 16 }} className="fu fu3">
                                {[
                                    { icon: <CheckCircleOutlined />, value: overallStats.cc ?? '—', label: 'TB Chuyên cần', color: C.blue, bg: C.blueBg },
                                    { icon: <FileTextOutlined />,    value: overallStats.bt ?? '—', label: 'TB Bài tập', color: C.emerald, bg: C.emeraldBg },
                                    { icon: <ThunderboltOutlined />, value: overallStats.kt ?? '—', label: 'TB Bài thi', color: '#8b5cf6', bg: '#f3e8ff' },
                                    { icon: <TrophyOutlined />,      value: gradeData.length,        label: 'Học phần', sub: 'đang học', color: C.amber, bg: C.amberBg },
                                ].map((s, i) => (
                                    <Col key={i} xs={12} md={6}>
                                        <StatTile {...s} />
                                    </Col>
                                ))}
                            </Row>
                        )}

                        {/* ── CHARTS (radar + area) ── */}
                        {overallStats && (
                            <Row gutter={[14, 14]} style={{ marginBottom: 16 }} className="fu fu4">
                                {/* Radar */}
                                <Col xs={24} md={10}>
                                    <div className="liquid-glass" style={{ borderRadius: 16, padding: '18px 22px', height: '100%' }}>
                                        <div style={{ fontWeight: 700, fontSize: 14, color: C.slate900, marginBottom: 10 }}>Tổng quan năng lực</div>
                                        <ResponsiveContainer width="100%" height={220}>
                                            <RadarChart data={overallStats.radarData}>
                                                <PolarGrid stroke="#e2e8f0" />
                                                <PolarAngleAxis dataKey="subject" tick={{ fill: C.slate500, fontWeight: 700, fontSize: 12 }} />
                                                <Radar name="Điểm" dataKey="score" stroke={C.indigo} fill={C.indigo} fillOpacity={0.15} strokeWidth={2} dot={{ r: 4, fill: C.indigo }} />
                                                <ReTooltip content={<CustomTooltip />} />
                                            </RadarChart>
                                        </ResponsiveContainer>
                                    </div>
                                </Col>
                                {/* Area */}
                                <Col xs={24} md={14}>
                                    <div className="liquid-glass" style={{ borderRadius: 16, padding: '18px 22px', height: '100%' }}>
                                        <div style={{ fontWeight: 700, fontSize: 14, color: C.slate900, marginBottom: 10 }}>Diễn biến điểm chuyên cần</div>
                                        {areaData.length > 1 ? (
                                            <ResponsiveContainer width="100%" height={220}>
                                                <AreaChart data={areaData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                                    <defs>
                                                        <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                                                            <stop offset="5%"  stopColor={C.indigo} stopOpacity={0.15} />
                                                            <stop offset="95%" stopColor={C.indigo} stopOpacity={0.01} />
                                                        </linearGradient>
                                                    </defs>
                                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e8edf3" />
                                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: C.slate400, fontSize: 11, fontWeight: 600 }} />
                                                    <YAxis domain={[0, 10]} axisLine={false} tickLine={false} tick={{ fill: C.slate400, fontSize: 11, fontWeight: 600 }} />
                                                    <ReTooltip content={<CustomTooltip />} />
                                                    <Area type="monotone" dataKey="điểm" stroke={C.indigo} strokeWidth={2.5} fill="url(#areaGrad)" dot={{ r: 4, fill: C.indigo, strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 6 }} />
                                                </AreaChart>
                                            </ResponsiveContainer>
                                        ) : <ContentEmpty description="Chưa đủ dữ liệu" style={{ paddingTop: 40 }} />}
                                    </div>
                                </Col>
                            </Row>
                        )}

                        {/* ── HP CARDS ── */}
                        <div className="fu">
                            <div style={{ fontWeight: 700, fontSize: 16, color: C.slate900, marginBottom: 14 }}>Chi tiết điểm từng học phần</div>
                            <Row gutter={[14, 14]}>
                                {gradeData.map((hp, i) => {
                                    const s = getScoreStyle(hp.diemCuoi);
                                    return (
                                        <Col key={hp.key} xs={24} sm={12} lg={8}>
                                            <div className="liquid-glass gb-hp-card fu" style={{ borderTopColor: s.bar || C.slate300, animationDelay: `${i * 0.06}s` }}>
                                                {/* HP Header */}
                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                                                    <div>
                                                        <div style={{ fontWeight: 700, fontSize: 16, color: C.slate900, fontFamily: "var(--ui-font, Inter, sans-serif)", marginBottom: 4 }}>{hp.label}</div>
                                                        {hp.diemCuoi !== null && <GradeTag score={hp.diemCuoi} />}
                                                    </div>
                                                    {hp.diemCuoi !== null && (
                                                        <div style={{ fontSize: 28, fontWeight: 700, color: s.text, fontFamily: "var(--ui-font, Inter, sans-serif)", lineHeight: 1 }}>
                                                            {hp.diemCuoi}
                                                            <div style={{ fontSize: 11, color: C.slate400, fontWeight: 600, textAlign: 'right', marginTop: 2 }}>{hp.frozen ? 'Đã chốt' : 'Tạm tính'}</div>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Score breakdown */}
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
                                                    {[
                                                        { label: 'Chuyên cần', value: hp.diemCC, color: C.blue },
                                                        { label: 'Bài tập',    value: hp.diemBT, color: C.emerald },
                                                        ...hp.examScores.map((score,i) => ({label: 'KT lần ' + (i+1), value: displayScore(score), color: '#8b5cf6'})),
                                                        { label: 'TB bài thi', value: hp.diemKT, color: '#8b5cf6' },
                                                        ...(hp.projectGrade != null ? [{label:'Đồ án', value:hp.projectGrade, color:C.blue}] : []),
                                                    ].map(item => (
                                                        <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <div style={{ fontSize: 11, fontWeight: 700, color: C.slate500, width: 80, flexShrink: 0 }}>{item.label}</div>
                                                            <div style={{ flex: 1, height: 5, background: C.slate100, borderRadius: 4, overflow: 'hidden' }}>
                                                                <div style={{ height: '100%', width: `${((item.value || 0) / 10) * 100}%`, background: item.color, borderRadius: 4, transition: 'width 0.8s ease', opacity: 0.8 }} />
                                                            </div>
                                                            <div style={{ width: 36, textAlign: 'right', fontWeight: 700, fontSize: 13, color: item.value !== null ? item.color : C.slate300, fontFamily: "var(--ui-font, Inter, sans-serif)", flexShrink: 0 }}>
                                                                {item.value ?? '—'}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>

                                                {/* Lesson dots */}
                                                {hp.lessonDetails.length > 0 && (
                                                    <div>
                                                        <div style={{ fontSize: 11, fontWeight: 700, color: C.slate400, marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Điểm từng buổi</div>
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                                            {hp.lessonDetails.map(l => {
                                                                const ls = getScoreStyle(l.score);
                                                                return (
                                                                    <Tooltip key={l.buoi} title={`Buổi ${l.buoi}: ${l.score ?? 'Chưa có'}`}>
                                                                        <div style={{
                                                                            width: 24, height: 24, borderRadius: 6,
                                                                            background: l.score !== null ? ls.bg : C.slate100,
                                                                            border: `1px solid ${l.score !== null ? ls.border : C.slate200}`,
                                                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                                            fontSize: 9, fontWeight: 700, color: l.score !== null ? ls.text : C.slate300,
                                                                            cursor: 'default', fontFamily: "var(--ui-font, Inter, sans-serif)",
                                                                        }}>
                                                                            {l.score ?? '·'}
                                                                        </div>
                                                                    </Tooltip>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        </Col>
                                    );
                                })}
                            </Row>
                        </div>
                    </>
                )}
            </Spin>
        </div>
    );
};

// ─── MAIN EXPORT ──────────────────────────────────────────────────────────────
function GradebookPage() {
    const { userData, allUsers, hasRole } = useAuth();
    const userId   = userData?.auth?.uid;

    if (!userData || !allUsers) return (
        <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#eef2ff' }}>
            <Spin size="large" />
        </div>
    );

    if (hasRole(['admin', 'teacher', 'coordinator'])) {
        return <AdminTeacherView userId={userId} hasRole={hasRole} allUsers={allUsers} />;
    }

    if (hasRole(['student', 'parent'])) {
        const studentId = hasRole('student') ? userId : userData.firestore?.studentId;
        if (!studentId) return <Alert message="Lỗi" description="Không tìm thấy học sinh liên kết." type="error" style={{ margin: 24 }} />;
        return <StudentParentView studentId={studentId} allUsers={allUsers} isParent={studentId !== userId} />;
    }

    return <Alert message="Không có quyền truy cập." type="error" style={{ margin: 24 }} />;
}

export default GradebookPage;
