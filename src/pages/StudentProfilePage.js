import { gradeSnapshot, savedGrade, getGradeLabel } from '../utils/reportGrades';
import { enrolledDuring } from '../utils/studentStatus';
import { workModule, assignedTo, gradeAverage as calcAvg, gradeRadar } from '../utils/gradebookScores';
import { isStudentExempt } from '../utils/studentPause';
import ContentArt from '../components/common/ContentArt';
import ContentEmpty from '../components/common/ContentEmpty';
import { palette } from '../theme/designSystem';
/* --- File: src/pages/StudentProfilePage.js (v2 — giao diện đẹp hơn) ---
   Trang TỔNG KẾT HỌC TẬP theo TỪNG HỌC SINH — dành cho Admin/Giáo viên.
   Khác với GradebookPage.js (xem theo LỚP, liệt kê MỌI học sinh cho 1 học
   phần), trang này xem theo 1 HỌC SINH CỤ THỂ, xuyên suốt TẤT CẢ học phần
   em đã học — chọn tên → xem tổng quan toàn bộ quá trình → bấm vào 1 học
   phần để xem chi tiết điểm danh + điểm bài tập + điểm bài thi của riêng
   học phần đó.
*/
import React, { useState, useEffect, useMemo } from 'react';
import { Typography, Input, Button, Spin, Tag, Space, Row, Col } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import { ArrowLeftOutlined, CloseCircleOutlined, RightOutlined } from '@ant-design/icons';
import {
    UserOutlined, SearchOutlined, BookOutlined, TrophyOutlined, CalendarOutlined, FileTextOutlined,
} from '../theme/outlinedIcons';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { useUrlState } from '../utils/useUrlState';
import { Navigate } from 'react-router-dom';
import { getRoles } from '../utils/roles';
import {
    ResponsiveContainer, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Radar,
    AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip,
} from 'recharts';

const { Title, Text } = Typography;

const C = {
    indigo: palette.primary, indigoDk: palette.primaryHover, indigoBg: palette.primarySoft, indigoBorder: '#c7d2fe',
    purple: '#8b5cf6', purpleBg: '#f5f3ff',
    emerald: '#10b981', emeraldBg: '#ecfdf5',
    amber: '#f59e0b', amberBg: '#fffbeb',
    red: '#ef4444', redBg: '#fef2f2',
    slate900: '#0f172a', slate700: '#334155', slate500: '#64748b', slate400: '#94a3b8',
    slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

const ATT_STATUS_META = {
    present: { label: 'Có mặt', color: '#065f46', bg: '#d1fae5' },
    late: { label: 'Đi trễ', color: '#92400e', bg: '#fef3c7' },
    absent: { label: 'Vắng', color: '#991b1b', bg: '#fee2e2' },
    with_permission: { label: 'Vắng có phép', color: '#7c2d12', bg: '#ffedd5' },
};

const PAGE_CSS = `
  @keyframes spFadeUp { from{opacity:0;transform:translateY(14px)} to{opacity:1;transform:translateY(0)} }
  .sp-fu { animation: spFadeUp .5s cubic-bezier(.2,.9,.3,1) both; }
  .sp-fu2 { animation-delay: .05s; } .sp-fu3 { animation-delay: .1s; } .sp-fu4 { animation-delay: .15s; }
  .sp-glass { background: rgba(255,255,255,.9); backdrop-filter: blur(20px) saturate(160%); border: 1px solid rgba(148,163,184,0.3); box-shadow: 0 4px 24px rgba(99,102,241,.06); }
  .sp-student-card { transition: all .18s ease; cursor: pointer; }
  .sp-student-card:hover { transform: translateY(-3px); box-shadow: 0 10px 28px rgba(99,102,241,.16) !important; border-color: ${C.indigo} !important; }
  .sp-hp-card { transition: all .18s ease; cursor: pointer; }
  .sp-hp-card:hover { transform: translateY(-3px); box-shadow: 0 12px 30px rgba(99,102,241,.18) !important; border-color: ${C.indigo} !important; }
  .sp-item-row { transition: all .15s ease; }
  .sp-item-row:hover { background: ${C.slate50}; border-color: ${C.slate200} !important; }
  .sp-stat-tile { transition: transform .18s ease; }
  .sp-stat-tile:hover { transform: translateY(-2px); }
  .sp-tooltip { background: rgba(255,255,255,0.97) !important; border: 1px solid ${C.slate200} !important; border-radius: 14px !important; box-shadow: 0 8px 28px rgba(0,0,0,0.1) !important; padding: 10px 14px !important; }
`;

const SpTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    return (
        <div className="sp-tooltip">
            <div style={{ fontWeight: 700, marginBottom: 6, color: C.slate700, fontSize: 12.5 }}>{label}</div>
            {payload.map((p, i) => (
                <div key={i} style={{ color: p.color, display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: p.color }} />
                    {p.name}: <strong>{p.value}</strong>
                </div>
            ))}
        </div>
    );
};


const scoreColor = (score) => {
    if (score === null || score === undefined) return C.slate400;
    if (score >= 8) return C.emerald;
    if (score >= 6.5) return C.purple;
    if (score >= 5) return C.amber;
    return C.red;
};
const scoreBg = (score) => {
    if (score === null || score === undefined) return C.slate100;
    if (score >= 8) return C.emeraldBg;
    if (score >= 6.5) return C.purpleBg;
    if (score >= 5) return C.amberBg;
    return C.redBg;
};

// Thẻ chỉ số nhỏ dùng lặp lại nhiều nơi (header tổng quan + header chi tiết)
const StatTile = ({ icon, label, value, suffix, color, bg, sub, delay = 0 }) => (
    <div className={`sp-stat-tile sp-fu`} style={{ animationDelay: `${delay}s`, background: bg, borderRadius: 10, padding: '18px 20px', border: `1px solid ${color}22` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ width: 30, height: 30, borderRadius: 9, background: `${color}22`, display: 'flex', alignItems: 'center', justifyContent: 'center', color, fontSize: 14 }}>{icon}</div>
            <Text style={{ fontSize: 11.5, fontWeight: 700, color, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</Text>
        </div>
        <div style={{ fontSize: 30, fontWeight: 700, color: C.slate900, lineHeight: 1, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
            {value ?? '—'}{value !== null && value !== undefined && suffix}
        </div>
        {sub && <Text style={{ fontSize: 11.5, color: C.slate500, marginTop: 4, display: 'block' }}>{sub}</Text>}
    </div>
);

function StudentProfilePage() {
    const { userData, allUsers, allClasses, hasRole } = useAuth();
    const admin = hasRole('admin');
    const teacherId = userData?.auth?.uid;

    // Học sinh đang xem lưu vào URL (?studentId=...) — copy link gửi lại vào
    // đúng học sinh đó. Học phần đang xem chi tiết lưu riêng (?hpDetail=N).
    const [studentIdParam, setStudentIdParam] = useUrlState('studentId', null);
    const [hpDetailParam, setHpDetailParam] = useUrlState('hpDetail', null);

    const [searchText, setSearchText] = useState('');
    const [loading, setLoading] = useState(false);
    const [profile, setProfile] = useState(null);
    const hocPhanSummaries = useMemo(() => profile?.id === studentIdParam ? profile.rows : [], [profile, studentIdParam]);

    const students = useMemo(() => {
        const assignedStudents = new Set((allClasses || []).filter(cls =>
            cls.teacherId === teacherId || cls.teacherIds?.includes(teacherId)).flatMap(cls => cls.studentIds || []));
        return (allUsers || []).filter(u => getRoles(u).includes('student') && (admin || assignedStudents.has(u.key)));
    }, [allUsers, allClasses, admin, teacherId]);

    const filteredStudents = useMemo(() => {
        if (!searchText) return students;
        const t = searchText.toLowerCase();
        return students.filter(s => s.displayName?.toLowerCase().includes(t) || s.email?.toLowerCase().includes(t));
    }, [students, searchText]);

    const selectedStudent = students.find(s => s.key === studentIdParam);

    useEffect(() => {
        if (!studentIdParam || !selectedStudent) return;
        let active = true;
        const rows = async (table, ...constraints) => {
            const snap = await getDocs(query(collection(db, table), ...constraints));
            return snap.docs.map(d => ({ ...d.data(), key: d.id, id: d.id }));
        };
        const fetchAll = async () => {
            setLoading(true);
            setProfile(null);
            try {
                const [classes, subjects] = await Promise.all([
                    rows('classes', where('studentIds', 'array-contains', studentIdParam)),
                    rows('subjects'),
                ]);
                const list = [];
                for (const cls of classes) {
                    if (!active) return;
                    if (!admin && cls.teacherId !== teacherId && !cls.teacherIds?.includes(teacherId)) continue;
                    const inClass = where('classId', '==', cls.key);
                    const mine = where('studentId', '==', studentIdParam);
                    const noAttendance = cls.attendanceRequired === false;
                    const [history, hw, tests, submissions, projects] = await Promise.all([
                        rows('lessons', inClass, where('status', '==', 'completed')),
                        rows('assignments', inClass), rows('exams', inClass),
                        rows('submissions', inClass, mine),
                        noAttendance ? [] : rows('capstone_projects', inClass),
                    ]);
                    const applicable = (items, kind) => items.filter(d => assignedTo(d, studentIdParam)
                        && !isStudentExempt(cls, studentIdParam, d, kind))
                        .map(d => ({...d, hocPhan: workModule(d, cls)}));
                    const assignments = applicable(hw, 'assignment');
                    const exams = applicable(tests, 'exam');
                    const results = (await Promise.all(exams.map(e =>
                        rows('examResults', where('examId', '==', e.id), mine)))).flat();
                    const subject = subjects.find(s => s.key === cls.subjectId);
                    const modules = new Set([...history, ...assignments, ...exams, ...projects]
                        .map(d => Number(d.hocPhan)).filter(Boolean));
                    for (const hp of modules) {
                        if (!active) return;
                        const lessons = history.filter(l => Number(l.hocPhan) === hp);
                        if (!enrolledDuring(cls, studentIdParam, lessons)) continue;
                        const report = lessons.find(l => Number(l.buoi) === 12)?.periodicStudentReports?.[studentIdParam];
                        const frozen = savedGrade(report);
                        const project = projects.find(p => Number(p.hocPhan) === hp);
                        const capstone = project && !frozen ? { project, submissions:
                            await rows('capstone_submissions', where('projectId', '==', project.id)) } : null;
                        const snapshot = frozen ? report.gradeSnapshot || {} : gradeSnapshot(
                            {hocPhan: hp, buoi: 12}, studentIdParam, lessons,
                            {classroom: cls, assignments, exams, results, submissions, capstone});
                        const score = frozen || snapshot.finalSummary;
                        const daily = snapshot.dailyRecords || [];
                        const present = daily.filter(d => ['present','late'].includes(d.attendance)).length;
                        const details = (type) => (snapshot.gradeList || []).filter(g => g.type === type)
                            .map((g,i) => ({...g, key:i, score: g.score == null ? null : Number(g.score.toFixed(2))}));
                        const homework = details('BTVN'), papers = details('Bài thi');
                        list.push({
                            classId: cls.key, className: cls.className, hocPhan: hp, noAttendance,
                            tenHocPhan: subject?.hocPhan?.[hp-1]?.tenHocPhan || 'Học phần ' + hp,
                            lessonCount: daily.length, attendanceRate: !noAttendance && daily.length ? Math.round(100*present/daily.length) : null,
                            daily: score.daily, lessons: daily, assignments: homework, exams: papers,
                            asmAvg: score.hasAsm === false ? null : score.avgAsm ?? null,
                            examAvg: score.weights?.examTotal === 0 ? null : score.avgExam ?? null,
                            project: score.capstone, gpa: score.gpa10, frozen: Boolean(frozen),
                        });
                    }
                }
                if (active) setProfile({id:studentIdParam, classes:classes.filter(cls => admin || cls.teacherId === teacherId || cls.teacherIds?.includes(teacherId)), rows:list.sort((a,b) => a.hocPhan-b.hocPhan)});
            } catch (error) {
                if (active) setProfile({id:studentIdParam, rows:[], error:true});
            } finally {
                if (active) setLoading(false);
            }
        };
        fetchAll();
        return () => { active = false; };
    }, [studentIdParam, selectedStudent, admin, teacherId]);

    const overallStats = useMemo(() => {
        const withAttendance = hocPhanSummaries.filter(h => h.attendanceRate !== null);
        const avgAttendance = withAttendance.length ? Math.round(withAttendance.reduce((a, h) => a + h.attendanceRate, 0) / withAttendance.length) : null;
        const allAsm = hocPhanSummaries.filter(h => h.asmAvg !== null).map(h => h.asmAvg);
        const allExam = hocPhanSummaries.filter(h => h.examAvg !== null).map(h => h.examAvg);
        return {
            totalHocPhan: hocPhanSummaries.length,
            avgAttendance,
            avgDaily: calcAvg(hocPhanSummaries.filter(h => !h.noAttendance).map(h => h.daily)),
            avgProject: calcAvg(hocPhanSummaries.map(h => h.project)),
            avgAsm: calcAvg(allAsm),
            avgExam: calcAvg(allExam),
        };
    }, [hocPhanSummaries]);

    const radarData = useMemo(() => gradeRadar(overallStats.avgDaily,
        overallStats.avgAsm, overallStats.avgExam, overallStats.avgProject), [overallStats]);

    // Dữ liệu cho biểu đồ xu hướng theo THỜI GIAN (theo thứ tự học phần đã học)
    const progressData = useMemo(() =>
        hocPhanSummaries.map(hp => ({
            name: `HP${hp.hocPhan}`,
            'Bài tập': hp.asmAvg,
            'Bài thi': hp.examAvg,
            'Đồ án': hp.project,
        })).filter(d => d['Bài tập'] !== null || d['Bài thi'] !== null || d['Đồ án'] != null),
    [hocPhanSummaries]);

    const hpDetail = useMemo(() => {
        if (!hpDetailParam) return null;
        const [classId, hpStr] = hpDetailParam.split('::');
        const hp = parseInt(hpStr);
        const summary = hocPhanSummaries.find(h => h.classId === classId && h.hocPhan === hp);
        if (!summary) return null;
        return {summary, lessons:summary.lessons, assignments:summary.assignments, exams:summary.exams};
    }, [hpDetailParam, hocPhanSummaries]);

    const totals = hp => hp.noAttendance ? null : (
        <div style={{marginTop:12, lineHeight:1.8}}>
            Chuyên cần <strong>{hp.daily ?? '—'}</strong> · Đồ án <strong>{hp.project ?? '—'}</strong>
            <br/>Cuối HP <strong>{hp.gpa ?? 'Chưa đủ điểm'}</strong>
            {hp.gpa != null && ' · ' + getGradeLabel(hp.gpa)}
            {hp.gpa != null && <Tag style={{marginLeft:8}}>{hp.frozen ? 'Đã chốt' : 'Tạm tính'}</Tag>}
        </div>
    );

    if (!hasRole(['admin', 'teacher', 'coordinator'])) return <Navigate to="/" replace />;

    // ═══ TRANG CHI TIẾT 1 HỌC PHẦN — toàn màn hình ═════════════════════════
    if (hpDetail) {
        return (
            <div style={{ minHeight: '100vh', background: C.slate50 }}>
                <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0',
                    background: `linear-gradient(135deg, ${C.indigoDk} 0%, #312e81 60%, ${C.indigoDk} 100%)`,
                    padding: '20px 32px', position: 'relative', overflow: 'hidden',
                }}>
                    <div style={{ position: 'absolute', top: -60, right: 80, width: 220, height: 220, borderRadius: '50%', background: 'rgba(139,92,246,0.15)', pointerEvents: 'none' }} />
                    <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                        <Button icon={<ArrowLeftOutlined />} onClick={() => setHpDetailParam(null)}
                            style={{ borderRadius: 10, fontWeight: 700, background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(148,163,184,0.3)', color: "var(--page-ink, #1e293b)" }}>
                            Quay lại tổng quan
                        </Button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <Avatar size={44} src={selectedStudent?.photoURL} icon={<UserOutlined />} style={{ background: 'rgba(255,255,255,0.15)', border: '1.5px solid rgba(148,163,184,0.3)', color: "var(--page-ink, #1e293b)" }} />
                            <div>
                                <div style={{ fontWeight: 700, fontSize: 18, color: "var(--page-ink, #1e293b)", letterSpacing: '-0.3px' }}>{selectedStudent?.displayName}</div>
                                <div style={{ fontSize: 12.5, color: "var(--page-muted, #475569)", fontWeight: 600 }}>{hpDetail.summary.tenHocPhan} · Lớp {hpDetail.summary.className}</div>
                            </div>
                        </div>
                    </div>
                </div>

                <div style={{ padding: 'var(--content-pad) 0' }}>
                    <Row gutter={16} style={{ marginBottom: 32 }}>
                        {!hpDetail.summary.noAttendance && <Col span={8}>
                            <StatTile icon={<CalendarOutlined />} label="Tỷ lệ tham gia" value={hpDetail.summary.attendanceRate} suffix="%"
                                color={C.indigo} bg={C.indigoBg} sub={`${hpDetail.summary.lessonCount} buổi đã học`} delay={0} />
                        </Col>}
                        <Col span={8}>
                            <StatTile icon={<FileTextOutlined />} label="TB Bài tập" value={hpDetail.summary.asmAvg}
                                color={scoreColor(hpDetail.summary.asmAvg)} bg={scoreBg(hpDetail.summary.asmAvg)} sub={`${hpDetail.assignments.length} bài tập`} delay={0.05} />
                        </Col>
                        <Col span={8}>
                            <StatTile icon={<TrophyOutlined />} label="TB Bài thi" value={hpDetail.summary.examAvg}
                                color={scoreColor(hpDetail.summary.examAvg)} bg={scoreBg(hpDetail.summary.examAvg)} sub={`${hpDetail.exams.length} bài thi`} delay={0.1} />
                        </Col>
                    </Row>

                    {totals(hpDetail.summary)}
                    {/* Điểm danh chi tiết từng buổi */}
                    {!hpDetail.summary.noAttendance && <div className="sp-fu sp-fu2" style={{ marginBottom: 32 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                            <div style={{ width: 28, height: 28, borderRadius: 8, background: C.indigoBg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><CalendarOutlined style={{ color: C.indigo, fontSize: 13 }} /></div>
                            <Title level={5} style={{ margin: 0, fontWeight: 700, color: C.slate900 }}>Điểm danh từng buổi</Title>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                            {hpDetail.lessons.map(l => {
                                const status = l.attendance === 'excused' ? 'with_permission' : l.attendance || 'unknown';
                                const meta = ATT_STATUS_META[status] || {label:'Chưa ghi nhận',color:C.slate400};
                                return (
                                    <div key={l.key} className="sp-glass" style={{ borderRadius: 10, padding: '10px 16px', minWidth: 110, textAlign: 'center', borderTop: `3px solid ${meta.color}` }}>
                                        <div style={{ fontSize: 11, fontWeight: 700, color: C.slate500 }}>Buổi {l.buoi}</div>
                                        <div style={{ fontSize: 10, color: C.slate400, marginBottom: 4 }}>{l.date ? new Date(l.date).toLocaleDateString('vi-VN') : ''}</div>
                                        <span style={{ display: 'inline-block', padding: '2px 10px', borderRadius: 16, fontSize: 11, fontWeight: 700, color: meta.color, background: meta.bg }}>{meta.label}</span>
                                    </div>
                                );
                            })}
                            {hpDetail.lessons.length === 0 && <ContentEmpty description="Chưa có buổi học nào hoàn thành." compact style={{ width: '100%', padding: '20px 0' }} />}
                        </div>
                    </div>}

                    {/* Bài tập */}
                    <div className="sp-fu sp-fu3" style={{ marginBottom: 32 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                            <div style={{ width: 28, height: 28, borderRadius: 8, background: C.purpleBg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><FileTextOutlined style={{ color: C.purple, fontSize: 13 }} /></div>
                            <Title level={5} style={{ margin: 0, fontWeight: 700, color: C.slate900 }}>Bài tập</Title>
                        </div>
                        {hpDetail.assignments.length === 0 ? <ContentEmpty description="Chưa có bài tập nào." compact /> : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {hpDetail.assignments.map(a => (
                                    <div key={a.key} className="sp-item-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', border: `1px solid ${C.slate200}`, borderRadius: 10, background: '#fff' }}>
                                        <div>
                                            <Text strong style={{ fontSize: 14, color: C.slate900 }}>{a.title}</Text>
                                            <div style={{ fontSize: 11.5, color: C.slate400, marginTop: 2 }}>Hạn: {a.dueDate ? new Date(a.dueDate).toLocaleDateString('vi-VN') : '—'}</div>
                                        </div>
                                        {a.score !== undefined && a.score !== null ? (
                                            <div style={{ background: scoreBg(a.score), color: scoreColor(a.score), borderRadius: 16, padding: '5px 16px', fontWeight: 700, fontSize: 15, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{a.score}đ</div>
                                        ) : (
                                            <Tag icon={<CloseCircleOutlined />} style={{ borderRadius: 16, color: C.slate400, background: C.slate50, border: 'none', fontWeight: 600 }}>Chưa có điểm</Tag>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Bài thi */}
                    <div className="sp-fu sp-fu4">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                            <div style={{ width: 28, height: 28, borderRadius: 8, background: C.amberBg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><TrophyOutlined style={{ color: C.amber, fontSize: 13 }} /></div>
                            <Title level={5} style={{ margin: 0, fontWeight: 700, color: C.slate900 }}>Bài thi</Title>
                        </div>
                        {hpDetail.exams.length === 0 ? <ContentEmpty description="Chưa có bài thi nào." compact /> : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {hpDetail.exams.map(e => (
                                    <div key={e.key} className="sp-item-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', border: `1px solid ${C.slate200}`, borderRadius: 10, background: '#fff' }}>
                                        <div>
                                            <Text strong style={{ fontSize: 14, color: C.slate900 }}>{e.title}</Text>
                                            <div style={{ fontSize: 11.5, color: C.slate400, marginTop: 2 }}>{e.dueDate ? new Date(e.dueDate).toLocaleDateString("vi-VN") : ""}</div>
                                        </div>
                                        {e.score !== undefined && e.score !== null ? (
                                            <div style={{ background: scoreBg(e.score), color: scoreColor(e.score), borderRadius: 16, padding: '5px 16px', fontWeight: 700, fontSize: 15, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{e.score}đ</div>
                                        ) : (
                                            <Tag icon={<CloseCircleOutlined />} style={{ borderRadius: 16, color: C.slate400, background: C.slate50, border: 'none', fontWeight: 600 }}>Chưa có điểm</Tag>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // ═══ TRANG TỔNG QUAN 1 HỌC SINH (sau khi đã chọn) ══════════════════════
    if (studentIdParam && selectedStudent) {
        return (
            <div style={{ minHeight: '100vh', background: C.slate50 }}>
                <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
                <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0',
                    background: `linear-gradient(135deg, ${C.indigoDk} 0%, #312e81 55%, #581c87 100%)`,
                    padding: '32px 32px 44px', position: 'relative', overflow: 'hidden',
                }}>
                    <div style={{ position: 'absolute', top: -80, right: 60, width: 280, height: 280, borderRadius: '50%', background: 'rgba(139,92,246,0.18)', pointerEvents: 'none' }} />
                    <div style={{ position: 'absolute', bottom: -100, left: 100, width: 220, height: 220, borderRadius: '50%', background: 'rgba(99,102,241,0.15)', pointerEvents: 'none' }} />
                    <div style={{ position: 'relative', zIndex: 1 }}>
                        <Button icon={<ArrowLeftOutlined />} onClick={() => setStudentIdParam(null)}
                            style={{ borderRadius: 10, fontWeight: 700, marginBottom: 20, background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(148,163,184,0.3)', color: "var(--page-ink, #1e293b)" }}>
                            Chọn học sinh khác
                        </Button>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                            <Avatar size={76} src={selectedStudent.photoURL} icon={<UserOutlined />} style={{ background: 'rgba(255,255,255,0.15)', border: '2.5px solid rgba(148,163,184,0.3)', color: "var(--page-ink, #1e293b)", fontSize: 32 }} />
                            <div>
                                <div style={{ fontSize: 26, fontWeight: 700, color: "var(--page-ink, #1e293b)", letterSpacing: '-0.5px' }}>{selectedStudent.displayName}</div>
                                <div style={{ fontSize: 13.5, color: "var(--page-muted, #475569)", fontWeight: 500, marginBottom: 8 }}>{selectedStudent.email}</div>
                                <Space size={6} wrap>
                                    {(profile?.id === studentIdParam ? profile.classes || [] : []).map(c => (
                                        <Tag key={c.key} style={{ borderRadius: 16, fontWeight: 700, background: 'rgba(255,255,255,0.15)', color: "var(--page-ink, #1e293b)", border: '1px solid rgba(148,163,184,0.3)' }}>{c.className}</Tag>
                                    ))}
                                </Space>
                            </div>
                        </div>
                    </div>
                </div>

                {profile?.error && <p role="alert">Chưa tải được điểm. Vui lòng thử lại.</p>}
                <Spin spinning={loading}>
                    <div style={{ paddingBlockEnd: 'var(--content-pad)' }}>
                        {/* Thống kê tổng quan — thẻ nổi đè lên phần gradient */}
                        <Row gutter={16} style={{ marginTop: -28, marginBottom: 32, position: 'relative', zIndex: 2 }}>
                            <Col span={6}>
                                <StatTile icon={<BookOutlined />} label="Học phần đã học" value={overallStats.totalHocPhan} color={C.slate700} bg="#fff" delay={0} />
                            </Col>
                            {overallStats.avgAttendance !== null && <Col span={6}>
                                <StatTile icon={<CalendarOutlined />} label="Tỷ lệ tham gia TB" value={overallStats.avgAttendance} suffix="%" color={C.indigo} bg="#fff" delay={0.05} />
                            </Col>}
                            <Col span={6}>
                                <StatTile icon={<FileTextOutlined />} label="TB Bài tập" value={overallStats.avgAsm} color={scoreColor(overallStats.avgAsm)} bg="#fff" delay={0.1} />
                            </Col>
                            <Col span={6}>
                                <StatTile icon={<TrophyOutlined />} label="TB Bài thi" value={overallStats.avgExam} color={scoreColor(overallStats.avgExam)} bg="#fff" delay={0.15} />
                            </Col>
                        </Row>

                        {/* Biểu đồ Radar (năng lực) + Xu hướng theo thời gian */}
                        <Row gutter={16} style={{ marginBottom: 32 }}>
                            {radarData.length > 2 && <Col span={10}>
                                <div className="sp-glass sp-fu sp-fu2" style={{ borderRadius: 16, padding: '20px 24px', height: '100%' }}>
                                    <Text strong style={{ fontSize: 14, color: C.slate900, display: 'block', marginBottom: 4 }}>Sơ đồ năng lực tổng quát</Text>
                                    <Text style={{ fontSize: 11.5, color: C.slate400, display: 'block', marginBottom: 12 }}>Trung bình trên thang điểm 10, gộp mọi học phần</Text>
                                    {radarData.length > 2 && radarData.some(d => d.score > 0) ? (
                                        <ResponsiveContainer width="100%" height={230}>
                                            <RadarChart data={radarData}>
                                                <PolarGrid stroke={C.slate200} />
                                                <PolarAngleAxis dataKey="subject" tick={{ fill: C.slate500, fontWeight: 700, fontSize: 12.5 }} />
                                                <PolarRadiusAxis domain={[0, 10]} tick={false} axisLine={false} />
                                                <Radar name="Điểm" dataKey="score" stroke={C.indigo} fill={C.indigo} fillOpacity={0.18} strokeWidth={2.5} dot={{ r: 4, fill: C.indigo }} />
                                                <ReTooltip content={<SpTooltip />} />
                                            </RadarChart>
                                        </ResponsiveContainer>
                                    ) : <ContentEmpty description="Chưa đủ dữ liệu" compact style={{ padding: '30px 0' }} />}
                                </div>
                            </Col>}
                            <Col span={radarData.length > 2 ? 14 : 24}>
                                <div className="sp-glass sp-fu sp-fu3" style={{ borderRadius: 16, padding: '20px 24px', height: '100%' }}>
                                    <Text strong style={{ fontSize: 14, color: C.slate900, display: 'block', marginBottom: 4 }}>Xu hướng điểm số qua từng học phần</Text>
                                    <Text style={{ fontSize: 11.5, color: C.slate400, display: 'block', marginBottom: 12 }}>Theo dõi tiến bộ (hoặc sa sút) theo thời gian</Text>
                                    {progressData.length > 1 ? (
                                        <ResponsiveContainer width="100%" height={230}>
                                            <AreaChart data={progressData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                                <defs>
                                                    <linearGradient id="spAsmGrad" x1="0" y1="0" x2="0" y2="1">
                                                        <stop offset="5%" stopColor={C.purple} stopOpacity={0.22} />
                                                        <stop offset="95%" stopColor={C.purple} stopOpacity={0.01} />
                                                    </linearGradient>
                                                    <linearGradient id="spExamGrad" x1="0" y1="0" x2="0" y2="1">
                                                        <stop offset="5%" stopColor={C.amber} stopOpacity={0.22} />
                                                        <stop offset="95%" stopColor={C.amber} stopOpacity={0.01} />
                                                    </linearGradient>
                                                </defs>
                                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e8edf3" />
                                                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: C.slate400, fontSize: 11.5, fontWeight: 700 }} />
                                                <YAxis domain={[0, 10]} axisLine={false} tickLine={false} tick={{ fill: C.slate400, fontSize: 11.5, fontWeight: 600 }} />
                                                <ReTooltip content={<SpTooltip />} />
                                                <Area type="monotone" dataKey="Bài tập" stroke={C.purple} strokeWidth={2.5} fill="url(#spAsmGrad)" dot={{ r: 4, fill: C.purple, strokeWidth: 2, stroke: '#fff' }} />
                                                <Area type="monotone" dataKey="Bài thi" stroke={C.amber} strokeWidth={2.5} fill="url(#spExamGrad)" dot={{ r: 4, fill: C.amber, strokeWidth: 2, stroke: '#fff' }} />
                                                <Area type="monotone" dataKey="Đồ án" stroke={C.indigo} fill="none" strokeWidth={2.5} dot={{r:4}} />
                                            </AreaChart>
                                        </ResponsiveContainer>
                                    ) : <ContentEmpty description="Cần ít nhất 2 học phần để vẽ xu hướng" compact style={{ padding: '30px 0' }} />}
                                </div>
                            </Col>
                        </Row>

                        {/* Danh sách học phần — bấm vào để xem chi tiết */}
                        <div className="sp-fu sp-fu2" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                            <div style={{ width: 30, height: 30, borderRadius: 9, background: C.indigoBg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><BookOutlined style={{ color: C.indigo, fontSize: 14 }} /></div>
                            <Title level={4} style={{ margin: 0, fontWeight: 700, color: C.slate900 }}><ContentArt name="grades" /> Kết quả theo từng học phần</Title>
                        </div>

                        {hocPhanSummaries.length === 0 ? (
                            <div className="sp-glass" style={{ borderRadius: 16, padding: '60px 20px' }}>
                                <ContentEmpty description="Chưa có dữ liệu học tập nào cho học sinh này." />
                            </div>
                        ) : (
                            <Row gutter={[16, 16]}>
                                {hocPhanSummaries.map((hp, i) => (
                                    <Col span={12} key={`${hp.classId}-${hp.hocPhan}`}>
                                        <div
                                            onClick={() => setHpDetailParam(`${hp.classId}::${hp.hocPhan}`)}
                                            className="sp-hp-card sp-fu"
                                            style={{ animationDelay: `${0.05 * i}s`, background: '#fff', borderRadius: 10, padding: '20px 24px', border: `1.5px solid ${C.slate200}`, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}
                                        >
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                                                    <div style={{ '--page-ink': '#fff', '--page-muted': '#e2e8f0', width: 42, height: 42, borderRadius: 10, background: `linear-gradient(135deg, ${C.indigo}, ${C.purple})`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: "var(--page-ink, #1e293b)", fontWeight: 700, fontSize: 15, flexShrink: 0 }}>
                                                        HP{hp.hocPhan}
                                                    </div>
                                                    <div>
                                                        <Text strong style={{ fontSize: 15, color: C.slate900, display: 'block' }}>{hp.tenHocPhan}</Text>
                                                        <Text style={{ fontSize: 11.5, color: C.slate400 }}>{hp.className} · {hp.noAttendance ? `${hp.assignments.length} bài tập · ${hp.exams.length} bài thi` : `${hp.lessonCount} buổi`}</Text>
                                                    </div>
                                                </div>
                                                <RightOutlined style={{ color: C.slate400, fontSize: 12 }} />
                                            </div>
                                            <Row gutter={10}>
                                                {!hp.noAttendance && <Col span={8}>
                                                    <div style={{ background: C.indigoBg, borderRadius: 10, padding: '8px 10px', textAlign: 'center' }}>
                                                        <div style={{ fontSize: 9.5, color: C.indigo, fontWeight: 700, textTransform: 'uppercase', marginBottom: 2 }}>Tham gia</div>
                                                        <div style={{ fontSize: 17, fontWeight: 700, color: C.indigo, fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{hp.attendanceRate !== null ? `${hp.attendanceRate}%` : '—'}</div>
                                                    </div>
                                                </Col>}
                                                <Col span={8}>
                                                    <div style={{ background: scoreBg(hp.asmAvg), borderRadius: 10, padding: '8px 10px', textAlign: 'center' }}>
                                                        <div style={{ fontSize: 9.5, color: scoreColor(hp.asmAvg), fontWeight: 700, textTransform: 'uppercase', marginBottom: 2 }}>Bài tập</div>
                                                        <div style={{ fontSize: 17, fontWeight: 700, color: scoreColor(hp.asmAvg), fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{hp.asmAvg ?? '—'}</div>
                                                    </div>
                                                </Col>
                                                <Col span={8}>
                                                    <div style={{ background: scoreBg(hp.examAvg), borderRadius: 10, padding: '8px 10px', textAlign: 'center' }}>
                                                        <div style={{ fontSize: 9.5, color: scoreColor(hp.examAvg), fontWeight: 700, textTransform: 'uppercase', marginBottom: 2 }}>Bài thi</div>
                                                        <div style={{ fontSize: 17, fontWeight: 700, color: scoreColor(hp.examAvg), fontFamily: "var(--ui-font, Inter, sans-serif)" }}>{hp.examAvg ?? '—'}</div>
                                                    </div>
                                                </Col>
                                            </Row>
                                            {totals(hp)}
                                        </div>
                                    </Col>
                                ))}
                            </Row>
                        )}
                    </div>
                </Spin>
            </div>
        );
    }

    // ═══ TRANG CHỌN HỌC SINH (mặc định) ═════════════════════════════════════
    return (
        <div style={{ padding: '32px', minHeight: '100vh', background: C.slate50 }}>
            <style dangerouslySetInnerHTML={{ __html: PAGE_CSS }} />
            <section className="cd-control-panel" aria-label="Chọn học viên">
                <div className="cd-filter-heading">
                    <h2 className="cd-content-heading"><ContentArt name="people" /> Chọn học viên</h2>
                    <span className="cd-content-meta" aria-live="polite">{filteredStudents.length} học viên</span>
                </div>
                <Input
                    aria-label="Tên hoặc email học viên" size="large" placeholder="Tìm theo tên hoặc email"
                    prefix={<SearchOutlined style={{ color: C.slate400 }} />}
                    value={searchText} onChange={e => setSearchText(e.target.value)} allowClear
                    style={{ maxWidth: 480 }}
                />
            </section>

            {filteredStudents.length === 0 ? (
                <div className="sp-glass" style={{ borderRadius: 16, padding: '60px 20px' }}>
                    <ContentEmpty description="Không tìm thấy học sinh nào khớp." />
                </div>
            ) : (
                <Row gutter={[14, 14]}>
                    {filteredStudents.map((s, i) => (
                        <Col xs={24} sm={12} lg={8} xxl={6} key={s.key}>
                            <button type="button"
                                onClick={() => setStudentIdParam(s.key)}
                                className="sp-student-card sp-fu cd-admin-student-link"
                                style={{ animationDelay: `${Math.min(i * 0.03, 0.4)}s`, background: '#fff', borderRadius: 10, padding: '16px 18px', border: `1.5px solid ${C.slate200}`, display: 'flex', alignItems: 'center', gap: 12, boxShadow: "var(--ui-shadow, 0 3px 14px rgba(23,34,56,.045))" }}
                            >
                                <Avatar size={42} src={s.photoURL} icon={<UserOutlined />} style={{ background: C.indigoBg, color: C.indigo, flexShrink: 0, fontWeight: 700 }} />
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <Text strong style={{ display: 'block', fontSize: 13.5, color: C.slate900, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.displayName}</Text>
                                    <Text style={{ fontSize: 11.5, color: C.slate400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}>{s.email}</Text>
                                </div>
                                <RightOutlined aria-hidden="true" style={{ color: C.slate400, fontSize: 11, flexShrink: 0 }} />
                            </button>
                        </Col>
                    ))}
                </Row>
            )}
        </div>
    );
}

export default StudentProfilePage;
