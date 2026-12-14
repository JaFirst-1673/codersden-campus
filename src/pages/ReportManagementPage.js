import { detailedGrades } from '../services/firebase/reportBreakdown';
import { isBeforeStudentEnrollment } from '../utils/studentPause';
import { REPORT_SESSIONS, finalCurriculum } from '../utils/reportSchedule';
import { attendanceSummary } from '../utils/gradebookScores';
import { convertGradeToGPA, gradeSnapshot, savedGrade } from '../utils/reportGrades';
import { loadGradeSources } from '../services/firebase/reportGrades';
import { readReportSignature, reportSignature, subscribeReportSignature } from '../services/firebase/reportSignature';
import { Link } from 'react-router-dom';
import { useSearchInput } from '../hooks/useSearchInput';
import { EducationMailButton, EducationMailDialog } from '../components/EducationMail';
import ContentEmpty from '../components/common/ContentEmpty';
import FullscreenPanel from '../components/FullscreenPanel';
import { ReportBrand, ReportIcon } from '../components/ReportChrome';
/* --- File: src/pages/ReportManagementPage.js --- */
import React, { useState, useEffect, useMemo } from 'react';
import { Button, Checkbox, Dropdown, Input, Select, Spin, Table, Tag, message } from 'antd';
import { ArrowLeftOutlined, FileExcelOutlined, MailOutlined } from '@ant-design/icons';
import { AuditOutlined, BarChartOutlined, BookOutlined, ClockCircleOutlined,
    DownloadOutlined, EyeOutlined, FileTextOutlined, FormOutlined, MessageOutlined,
    ProfileOutlined, RobotOutlined, SaveOutlined, SearchOutlined, TeamOutlined,
    TrophyOutlined, WarningOutlined } from '../theme/outlinedIcons';
import { db } from '../firebaseConfig';
import { collection, query, where, or, getDocs, doc, getDoc, writeBatch, updateDoc, setDoc } from 'firebase/firestore';
import { useAuth } from '../context/UserContext';
import { getRoles } from '../utils/roles';
import moment from 'moment';
import PdfExportButton from '../components/PdfExportButton';
import { readReportStudentPortrait } from '../services/firebase/profileAvatar';
import { callClaude } from '../utils/aiProvider';
import { sanitizeAIHtml } from '../utils/sanitizeAI';

import FinalEvaluationModal from '../components/FinalEvaluationModal';
import EvaluationReportModal from '../components/EvaluationReportModal';
import RichTextEditor from '../components/RichTextEditor';
import ReportRoster from '../components/common/ReportRoster';
import { ReportPublicationStatus, ReportStudentIdentity, studentStatusLabels } from '../components/ReportStudentRow';
import { reportSignatureDate } from '../utils/reportSignatureDate';
import { filterActiveStudentIds } from '../utils/studentStatus';



const formatMark = n => n == null || !Number.isFinite(Number(n)) ? '—' : Number(n).toFixed(2);
async function readPeriod(report, users, publishedOnly = false) {
    const lesson = (await getDoc(doc(db, 'lessons', report.key))).data();
    if (!lesson) throw new Error('Không tìm thấy kỳ báo cáo');
    const reports = lesson.periodicStudentReports || {};
    const students = users.filter(u => report.studentIds.includes(u.key) && (!publishedOnly || reports[u.key]?.isPublished));
    const missing = students.some(u => !savedGrade(reports[u.key]));
    const [history, sources] = missing ? await Promise.all([
        getDocs(query(collection(db, 'lessons'), where('classId', '==', lesson.classId),
            where('hocPhan', '==', lesson.hocPhan), where('status', '==', 'completed')))
            .then(snap => snap.docs.map(d => ({...d.data(), key:d.id}))),
        loadGradeSources(lesson),
    ]) : [];
    function readStudent(id) {
        const report = reports[id];
        const frozen = savedGrade(report);
        const snapshot = frozen ? report.gradeSnapshot || {} : gradeSnapshot(lesson, id, history, sources);
        const {dailyRecords = [], gradeList = [], capstoneData = null} = snapshot;
        const summary = frozen || snapshot.finalSummary;
        const {weights, stage, avgExam, exam1, exam2} = summary;
        const w = Object.fromEntries(Object.entries(weights || {}).map(([k,v]) => [k,v/100]));
        const { present: presentCount, recorded: totalSessions, absent, excused } = attendanceSummary(dailyRecords);
        const absentCount = absent + excused;
        return {
            summary, dailyRecords, gradeList, studentCapstone:capstoneData, stage, w,
            totalSessions, presentCount, absentCount,
            attendanceRate: totalSessions ? Math.round(100*presentCount/totalSessions) : null,
            dailyScoreAvg:summary.daily, avgAsmScore:summary.avgAsm,
            hasAsm:summary.hasAsm ?? Boolean(w.asm), capstoneScore:summary.capstone,
            exam1Score:w.examTotal ? avgExam : exam1, exam2Score:exam2,
            gpa10:summary.gpa10,
        };
    }
    return {students, readStudent, currentReportSnap:lesson, dbOverviewText:lesson.overviewText || ''};
}

const reportDate = value => {
    const date = moment(value?.toDate ? value.toDate() : value);
    return value && date.isValid() ? date.format('DD/MM/YYYY') : 'Chưa đặt ngày';
};
const studentStatus = report => report?.isPublished ? 'published' : report ? 'draft' : 'missing';

function ReportStats({ items }) {
    return <dl className="report-stats">
        {items.map(([Icon, label, value, tone]) => <div key={label} data-tone={tone}>
            <ReportIcon icon={Icon} tone={tone} />
            <div><dt>{label}</dt><dd>{value}</dd></div>
        </div>)}
    </dl>;
}

function ReportProgress({ published, total }) {
    return <div className="report-progress">
        <span><strong>{published}/{total}</strong> đã công bố</span>
        <progress value={published} max={total || 1} aria-label={`${published} trên ${total} học viên đã công bố`} />
    </div>;
}

function ReportRow({ record, practiceClass, onSelectReport, onOpenOverview, onExportExcel, onDownloadAll, downloading }) {
    return <li className="report-period-row">
        <div className="report-identity">
            <div>
                <h3>{record.className}</h3>
                <p>{record.subjectName} · {record.teacherName}</p>
            </div>
        </div>
        <div className="report-period-meta">
            <strong>Học phần {record.hocPhan}</strong>
            <span>{reportDate(record.date)}</span>
        </div>
        <ReportProgress published={record.reportCount} total={record.totalStudents} />
        <div className="report-period-actions" role="group" aria-label={`Thao tác cho ${record.className}, Học phần ${record.hocPhan}`}>
            <div className="report-review-actions">
                <Button type="text" icon={<FormOutlined aria-hidden="true" />}
                    onClick={() => onSelectReport(record)}>Cá nhân</Button>
                {practiceClass ? <Link to={`/gradebook?classId=${encodeURIComponent(record.classId)}`}>Sổ điểm lớp</Link>
                    : <Button type="text" icon={<BarChartOutlined aria-hidden="true" />}
                        onClick={() => onOpenOverview(record)}>Cả lớp</Button>}
            </div>
            {!practiceClass && <Dropdown trigger={['click']} placement="bottomRight" menu={{ items: [
                { key: 'excel', label: 'Xuất Excel và link chia sẻ', icon: <FileExcelOutlined />, onClick: () => onExportExcel(record) },
                { key: 'zip', label: 'Tải tất cả PDF (ZIP)', icon: <DownloadOutlined />, disabled: downloading, onClick: () => onDownloadAll(record) },
            ] }}>
                <Button className="report-export-button" type="text" icon={<DownloadOutlined aria-hidden="true" />}
                    title="Xuất báo cáo" aria-haspopup="menu" loading={downloading}
                    aria-label={`Xuất báo cáo lớp ${record.className}, Học phần ${record.hocPhan}`} />
            </Dropdown>}
        </div>
    </li>;
}

const signatureFilters = [
    { value: 'all', label: 'Mọi trạng thái xác nhận' },
    { value: 'signed', label: 'Đã xác nhận' },
    { value: 'automatic', label: 'Tự xác nhận' },
    { value: 'unsigned', label: 'Chưa xác nhận' },
];

function useReportReceipts(lessonId, students, reports) {
    const [snapshot, setSnapshot] = useState(null);
    const scope = JSON.stringify([lessonId, students.filter(({ key }) => studentStatus(reports.get(key)) === 'published')
        .map(({ key }) => key).sort()]);
    useEffect(() => {
        const [id, publishedIds] = JSON.parse(scope);
        setSnapshot(null);
        if (!id || !publishedIds.length) return;
        let active = true;
        const saveReceipt = (studentId, receipt) => {
            if (!active) return;
            setSnapshot(previous => {
                const receipts = new Map(previous?.scope === scope ? previous.receipts : undefined);
                receipts.set(studentId, receipt);
                return { scope, receipts };
            });
        };
        // Keep listeners active for published reports even when their rows are filtered out.
        const stops = publishedIds.map(studentId => subscribeReportSignature(studentId, id,
            (data, fromCache) => saveReceipt(studentId, { data, fromCache }),
            () => saveReceipt(studentId, { error: true })));
        return () => { active = false; stops.forEach(stop => stop()); };
    }, [scope]);
    return snapshot?.scope === scope ? snapshot.receipts : null;
}

function getStudentSignature(report, receipt, lesson) {
    if (studentStatus(report) !== 'published') return { state: 'unpublished' };
    const signature = reportSignature(report, receipt?.data, lesson);
    if (signature?.automatic) return { state: 'automatic' };
    if (signature) return { state: 'signed', signedAt: reportSignatureDate(signature.signedAt) };
    if (!receipt) return { state: 'loading' };
    if (receipt.error || receipt.fromCache) return { state: 'unverified' };
    return { state: 'unsigned' };
}

function StudentSignatureCells({ state, signedAt }) {
    const statuses = {
        signed: <Tag color="green">Đã xác nhận</Tag>,
        automatic: <Tag color="blue">Tự xác nhận</Tag>,
        unsigned: <Tag color="gold">Chưa xác nhận</Tag>,
        unpublished: <Tag>Chưa công bố</Tag>,
        unverified: <Tag>Chưa xác minh</Tag>,
        loading: <span role="status">Đang tải…</span>,
    };
    return <>
        <td>{statuses[state]}</td>
        <td>{signedAt ? <time>{signedAt}</time> : '—'}</td>
    </>;
}

function StudentReportRow({ student, status, signature, lessonId, selection, canWrite, onWrite, onView }) {
    return <tr>
        {selection && <td><Checkbox aria-label={`Chọn ${student.displayName}`} checked={selection.checked} onChange={selection.onChange} /></td>}
        <th scope="row"><ReportStudentIdentity name={student.displayName} email={student.email} photo={student.avatar} /></th>
        <td><ReportPublicationStatus status={status} /></td>
        <StudentSignatureCells {...signature} />
        <td><div className="report-actions">
            {status === 'published' && <Button icon={<EyeOutlined />} onClick={() => onView(student)}>Xem báo cáo</Button>}
            {status === 'published' && <EducationMailButton kind="report" resourceId={lessonId} studentId={student.key} />}
            {canWrite && <Button type={status === 'published' ? 'default' : 'primary'} icon={<FormOutlined />} onClick={() => onWrite(student)}>
                {{ published: 'Chỉnh sửa', draft: 'Tiếp tục viết', missing: 'Viết nhận xét' }[status]}
            </Button>}
        </div></td>
    </tr>;
}

function ReportManagementPage() {
    const { userData, allUsers, hasRole } = useAuth();
    const currentUserId = userData?.auth?.uid;
    const reportRole = ['admin', 'teacher', 'coordinator'].find(role => hasRole(role));

    const [loading, setLoading]               = useState(true);
    const [pendingReports, setPendingReports] = useState([]);
    const [allClasses, setAllClasses] = useState([]);
    const [messageApi, contextHolder]         = message.useMessage();

    const [selectedReport, setSelectedReport]           = useState(null);
    const [studentsInClass, setStudentsInClass]         = useState([]);
    const [loadingStudents, setLoadingStudents]         = useState(false);
    const [studentQuery, setStudentQuery]                = useState('');
    const [studentFilter, setStudentFilter]              = useState('all');
    const [signatureFilter, setSignatureFilter] = useState('all');
    const [checkedStudents, setCheckedStudents] = useState(new Set());
    const [reminderStudents, setReminderStudents] = useState(null);

    const [isWriteModalOpen, setIsWriteModalOpen]   = useState(false);
    const [isViewModalOpen, setIsViewModalOpen]     = useState(false);
    const [modalParams, setModalParams]             = useState(null);
    const [studentReportsData, setStudentReportsData] = useState(new Map());
    const receipts = useReportReceipts(selectedReport?.key, studentsInClass, studentReportsData);

    const [isOverviewModalOpen, setIsOverviewModalOpen] = useState(false);
    const [overviewData, setOverviewData]               = useState(null);
    const [overviewText, setOverviewText]               = useState('');
    const [loadingOverviewAI, setLoadingOverviewAI]     = useState(false);
    const [savingOverview, setSavingOverview]           = useState(false);

    const { query: searchText, clear: clearSearch, inputProps: searchInput } = useSearchInput();
    const [filterClassId, setFilterClassId]   = useState(null);
    const [filterHocPhan, setFilterHocPhan]   = useState(null);

    // ── Curriculum manager ────────────────────────────────────────────────────
    const [activeMainTab, setActiveMainTab]     = useState('reports');
    const [currClassId,   setCurrClassId]       = useState(null);
    const [currHocPhan,   setCurrHocPhan]       = useState(1);
    const [currStage3DaHoc,  setCurrStage3DaHoc]  = useState('');
    const [currStage3SapHoc, setCurrStage3SapHoc] = useState('');
    const [savingCurriculum, setSavingCurriculum] = useState(false);
    const [loadingCurriculum, setLoadingCurriculum] = useState(false);

    // ── Bulk ZIP download ────────────────────────────────────────────────────
    const [downloadingAll, setDownloadingAll] = useState(new Set());

    // ── Fetch reports ─────────────────────────────────────────────────────────
    const reportRequest = React.useRef(0);
    const fetchReports = React.useCallback(async () => {
        const request = ++reportRequest.current;
        if (!currentUserId || !hasRole(['teacher', 'admin', 'coordinator'])) { setLoading(false); return; }
        try {
            setLoading(true);
            let classesQuery = !hasRole('admin')
                ? query(collection(db, 'classes'), or(where('teacherId', '==', currentUserId), where('teacherIds', 'array-contains', currentUserId)))
                : query(collection(db, 'classes'));
            const [classesSnap, subjectsSnap] = await Promise.all([getDocs(classesQuery), getDocs(collection(db, 'subjects'))]);
            if (reportRequest.current !== request) return;
            const fetchedClasses = classesSnap.docs.map(d => ({ key: d.id, ...d.data() }));
            setAllClasses(fetchedClasses);
            const subjectsMap = new Map(subjectsSnap.docs.map(d => [d.id, d.data().subjectName]));
            const classIds = fetchedClasses.map(c => c.key);
            if (!classIds.length) { setPendingReports([]); setLoading(false); return; }

            const lessonQueries = [];
            const groupSize = hasRole('admin') ? Math.floor(30 / REPORT_SESSIONS.length) : 1;
            for (let start = 0; start < classIds.length; start += groupSize) {
                lessonQueries.push(getDocs(query(collection(db, 'lessons'),
                    groupSize === 1 ? where('classId', '==', classIds[start]) : where('classId', 'in', classIds.slice(start, start + groupSize)),
                    where('buoi', 'in', REPORT_SESSIONS),
                    where('status', '==', 'completed')
                )));
            }
            const lessonDocs = (await Promise.all(lessonQueries)).flatMap(snapshot => snapshot.docs);
            if (reportRequest.current !== request) return;
            const reportsList = await Promise.all(lessonDocs.map(async (lessonDoc) => {
                const lesson = { key: lessonDoc.id, ...lessonDoc.data() };
                const classInfo = fetchedClasses.find(c => c.key === lesson.classId);
                const teacherInfo = allUsers?.find(u => u.key === classInfo?.teacherId);
                const publishedIds = Object.keys(lesson.periodicStudentReports || {}).filter(id => lesson.periodicStudentReports[id]?.isPublished);

                let capstoneData = null;
                if (lesson.buoi === 12) {
                    try {
                        const projSnap = await getDocs(query(collection(db, 'capstone_projects'),
                            where('classId', '==', lesson.classId),
                            where('hocPhan', '==', lesson.hocPhan)
                        ));
                        if (!projSnap.empty) {
                            const project = { key: projSnap.docs[0].id, ...projSnap.docs[0].data() };
                            const subSnap = await getDocs(query(collection(db, 'capstone_submissions'), where('projectId', '==', project.key)));
                            capstoneData = { project, submissions: subSnap.docs.map(s => ({ key: s.id, ...s.data() })) };
                        }
                    } catch (e) { console.error(e); }
                }

                return {
                    key: lesson.key, attendanceRequired: classInfo?.attendanceRequired !== false, className: classInfo?.className || 'N/A',
                    subjectName: subjectsMap.get(lesson.subjectId) || 'N/A',
                    teacherName: teacherInfo?.displayName || 'N/A',
                    sessionBuoi: lesson.buoi, classId: lesson.classId,
                    hocPhan: lesson.hocPhan, date: lesson.date || lesson.scheduledDate || null,
                    // studentIds gốc (đủ cả HS bảo lưu/nghỉ) — lọc hiển thị ở visibleReports bên dưới
                    allStudentIds: (classInfo?.studentIds || []).filter(id => !isBeforeStudentEnrollment(classInfo, id, lesson)),
                    publishedIds, capstoneData
                };
            }));

            if (reportRequest.current !== request) return;
            setPendingReports(reportsList.sort((a, b) => new Date(b.date) - new Date(a.date)));
        } catch (err) {
            if (reportRequest.current === request) messageApi.error("Không thể tải danh sách báo cáo.");
        } finally {
            if (reportRequest.current === request) setLoading(false);
        }
    }, [currentUserId, hasRole, allUsers, messageApi]);

    useEffect(() => {
        if (allUsers) fetchReports();
        return () => { reportRequest.current += 1; };
    }, [allUsers, fetchReports]);

    // ── Filter options ────────────────────────────────────────────────────────
    // Mặc định ẩn HS Bảo lưu/Nghỉ học khỏi báo cáo định kỳ — GV bật lại khi cần.
    const [showInactive, setShowInactive] = useState(false);
    const visibleReports = useMemo(() => pendingReports.map(r => {
        const classInfo = allClasses.find(c => c.key === r.classId);
        const studentIds = filterActiveStudentIds(classInfo, r.allStudentIds, showInactive);
        return { ...r, studentIds, totalStudents: studentIds.length, reportCount: studentIds.filter(id => r.publishedIds.includes(id)).length };
    }), [pendingReports, allClasses, showInactive]);
    const hiddenInactiveCount = useMemo(() => pendingReports.reduce((sum, r) => {
        const classInfo = allClasses.find(c => c.key === r.classId);
        return sum + (r.allStudentIds.length - filterActiveStudentIds(classInfo, r.allStudentIds, false).length);
    }, 0), [pendingReports, allClasses]);

    const classOptions = useMemo(() => allClasses.map(classroom => ({ value: classroom.key, label: classroom.className })), [allClasses]);
    const practiceClassId = allClasses.find(classroom => classroom.key === filterClassId && classroom.attendanceRequired === false)?.key;
    const selectedPracticeReport = allClasses.some(classroom => classroom.key === selectedReport?.classId && classroom.attendanceRequired === false);
    const hocPhanOptions = useMemo(() => Array.from(new Set(visibleReports.map(r => r.hocPhan))).sort((a,b)=>a-b).map(hp => ({ value: hp, label: `Học phần ${hp}` })), [visibleReports]);

    const filteredReports = useMemo(() => visibleReports.filter(r =>
        (!searchText || r.className.toLowerCase().includes(searchText.toLowerCase()) || r.subjectName.toLowerCase().includes(searchText.toLowerCase())) &&
        (!filterClassId || r.classId === filterClassId) &&
        (!filterHocPhan || r.hocPhan === filterHocPhan)
    ), [visibleReports, searchText, filterClassId, filterHocPhan]);

    const handleClearFilters = () => { clearSearch(); setFilterClassId(null); setFilterHocPhan(null); };

    // ── Summary stats ─────────────────────────────────────────────────────────
    const summaryStats = useMemo(() => {
        const total = filteredReports.length;
        const done  = filteredReports.filter(r => r.reportCount === r.totalStudents && r.totalStudents > 0).length;
        const totalStudents = filteredReports.reduce((s, r) => s + r.totalStudents, 0);
        const doneStudents  = filteredReports.reduce((s, r) => s + r.reportCount, 0);
        return { done, pending: total - done, totalStudents, doneStudents };
    }, [filteredReports]);

    // ── Load student data ─────────────────────────────────────────────────────
    const loadStudentDataForReport = async (report) => {
        setLoadingStudents(true);
        try {
            const snap = await getDoc(doc(db, 'lessons', report.key));
            if (!snap.exists()) return;
            setStudentReportsData(new Map(Object.entries(snap.data().periodicStudentReports || {})));
            setStudentsInClass((report.studentIds || []).map(uid =>
                allUsers.find(u => u.key === uid && getRoles(u).includes('student'))
            ).filter(Boolean).map((s, i) => ({ key: s.key, stt: i + 1, displayName: s.displayName, email: s.email, avatar: s.photoURL })));
        } catch (e) { messageApi.error("Không thể tải danh sách học sinh."); } finally { setLoadingStudents(false); }
    };

    // ── Save overview ─────────────────────────────────────────────────────────
    const handleSaveOverview = async () => {
        if (!overviewData?.lessonId) return;
        setSavingOverview(true);
        try {
            await updateDoc(doc(db, 'lessons', overviewData.lessonId), { overviewText });
            messageApi.success("Đã lưu Báo cáo Tổng quan!");
        } catch (e) { messageApi.error("Lỗi: " + e.message); } finally { setSavingOverview(false); }
    };

    // ── Load curriculum ─────────────────────────────────────────────────────
    const handleLoadCurriculum = async (classId = currClassId, hocPhan = currHocPhan) => {
        if (!classId) { messageApi.warning("Chọn lớp học trước!"); return; }
        setLoadingCurriculum(true);
        try {
            const currKey = `${classId}_${hocPhan}`;
            const snap = await getDoc(doc(db, 'curriculums', currKey));
            if (snap.exists()) {
                const data = snap.data();
                setCurrStage3DaHoc(finalCurriculum(data));
                setCurrStage3SapHoc(data.stage3?.sapHoc || '');
                messageApi.success("Đã tải nội dung học phần!");
            } else {
                setCurrStage3DaHoc(''); setCurrStage3SapHoc('');
                messageApi.info("Chưa có dữ liệu cho học phần này — hãy nhập mới.");
            }
        } catch(e) { messageApi.error("Lỗi: " + e.message); }
        finally { setLoadingCurriculum(false); }
    };

    // ── Upload Excel curriculum ──────────────────────────────────────────────
    const uploadExcelRef = React.useRef(null);

    const handleUploadExcel = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = ''; // reset input để upload lại cùng file

        if (!currClassId) { messageApi.warning('Chọn lớp học trước khi upload!'); return; }

        try {
            setLoadingCurriculum(true);
            const arrayBuffer = await file.arrayBuffer();
            const XLSX = await import('xlsx');
            const workbook = XLSX.read(arrayBuffer, { type: 'array' });

            // Tìm sheet "Kiến Thức Theo Kỳ"
            const sheetName = workbook.SheetNames.find(n =>
                n.includes('Ki') && (n.includes('Th') || n.includes('K'))
            ) || workbook.SheetNames[0];

            const ws   = workbook.Sheets[sheetName];
            const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

            // Tìm hàng của HP hiện tại — cột A chứa "HP{currHocPhan}:"
            // Bỏ qua 3 dòng đầu (title + subtitle + header)
            const hpLabel = `HP${currHocPhan}`;
            let targetRow = null;
            for (let i = 3; i < rows.length; i++) {
                const cell = String(rows[i][0] || '');
                if (cell.includes(hpLabel)) { targetRow = rows[i]; break; }
            }

            if (!targetRow) {
                messageApi.error(`Không tìm thấy "${hpLabel}" trong sheet "${sheetName}".`);
                return;
            }

            // Cột B=KỲ1 (daHoc), C=KỲ2, D=KỲ3, E=GỢI Ý KỲ TIẾP (sapHoc của kỳ 3)
            const ky1 = String(targetRow[1] || '').trim();
            const ky2 = String(targetRow[2] || '').trim();
            const ky3 = String(targetRow[3] || '').trim();
            const next = String(targetRow[4] || '').trim();

            setCurrStage3DaHoc(finalCurriculum({stage1:{daHoc:ky1}, stage2:{daHoc:ky2}, stage3:{daHoc:ky3}}));
            setCurrStage3SapHoc(next);

            messageApi.success(`✅ Đã đọc nội dung ${hpLabel} từ Excel! Nhấn "Lưu nội dung" để lưu.`);
        } catch (err) {
            messageApi.error('Lỗi đọc file Excel: ' + err.message);
        } finally {
            setLoadingCurriculum(false);
        }
    };

    // ── Save curriculum ──────────────────────────────────────────────────────
    const handleSaveCurriculum = async () => {
        if (!currClassId) { messageApi.warning("Chọn lớp học trước!"); return; }
        setSavingCurriculum(true);
        try {
            const currKey = `${currClassId}_${currHocPhan}`;
            await setDoc(doc(db, 'curriculums', currKey), {
                classId: currClassId,
                hocPhan: currHocPhan,
                updatedAt: new Date().toISOString(),
                stage3: { daHoc: currStage3DaHoc, sapHoc: currStage3SapHoc, fullModule: true },
            }, { merge: true });
            messageApi.success("Đã lưu! Khi viết nhận xét sẽ tự điền vào form.");
        } catch(e) { messageApi.error("Lỗi: " + e.message); }
        finally { setSavingCurriculum(false); }
    };

    // ── Export Excel ──────────────────────────────────────────────────────────
    const handleExportExcelLinks = async (report) => {
        if (!window.confirm('Tệp sẽ tạo liên kết báo cáo có thể mở bởi người nhận. Chỉ tiếp tục khi bạn đã xác minh quyền chia sẻ dữ liệu của từng học viên.')) return;
        messageApi.loading({ content: 'Đang trích xuất toàn bộ dữ liệu...', key: 'exportExcel' });
        try {
            const {students, readStudent, currentReportSnap, dbOverviewText} = await readPeriod(report, allUsers, true);
            if (!students.length) {
                messageApi.warning({ content: 'Chưa có báo cáo nào được công bố trong kỳ này.', key: 'exportExcel' });
                return;
            }
            const batch = writeBatch(db);
            const domain = window.location.origin;
            const excelData = [];

            for (const student of students) {
                const {summary, dailyRecords, gradeList, studentCapstone, totalSessions, attendanceRate,
                    absentCount, dailyScoreAvg, avgAsmScore, hasAsm, capstoneScore, exam1Score, exam2Score,
                    stage, w, gpa10} = readStudent(student.key);
                const hasExam = w.examTotal > 0 || w.exam1 > 0 || w.exam2 > 0;
                const avgExamScore = summary.avgExam;
                const converted = summary;
                const studentReport = currentReportSnap?.periodicStudentReports?.[student.key] || null;

                const data = {
                    studentInfo: { name: student.displayName || 'Học viên' },
                    classInfo: { attendanceRequired: report.attendanceRequired !== false, className: report.className || '', subjectName: report.subjectName || '', teacherName: report.teacherName || '', hocPhan: report.hocPhan, buoi: report.sessionBuoi, exportDate: moment().format('DD/MM/YYYY') },
                    stats: {
                        attendanceRate, absentCount, totalCount: totalSessions, dailyScoreAvg: formatMark(dailyScoreAvg),
                        avgAsm: hasAsm ? formatMark(avgAsmScore) : '-',
                        avgExam: hasExam ? formatMark(avgExamScore) : '-',
                        exam1: (w.exam1 || w.examTotal) > 0 ? formatMark(exam1Score) : '-',
                        exam2: w.exam2 > 0 ? formatMark(exam2Score) : '-',
                        capstoneScore: w.cap > 0 ? capstoneScore : '-',
                        gpa10: formatMark(gpa10), letterGrade: converted.letter, gpa4: converted.gpa4,
                        weights: w, stage, hasAsm,
                    },
                    dailyRecords,
                    gradeList,
                    capstoneData: studentCapstone,
                    periodicReport: studentReport,
                    overviewText: dbOverviewText,
                    finalSummary: summary,
                };

                const studentShareRef = doc(collection(db, 'student_public_reports'));
                batch.set(studentShareRef, {
                    ...data, type: 'student_report', classId: report.classId, studentId: student.key,
                    lessonId: report.key, published: true,
                    reportData: { reviewContent: studentReport?.reviewContent || '' },
                    createdAt: new Date().toISOString(),
                });
                excelData.push({
                    "Phân loại": "CÁ NHÂN",
                    "Tên / Học sinh": data.studentInfo.name,
                    "Link Xem Báo Cáo (Public)": `${domain}/p/${studentShareRef.id}`,
                });
            }

            const XLSX = await import('xlsx');
            await batch.commit();
            const ws = XLSX.utils.json_to_sheet(excelData);
            ws['!cols'] = [{ wch: 15 }, { wch: 30 }, { wch: 60 }];
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "Links_Bao_Cao");
            XLSX.writeFile(wb, `Links_BaoCao_HP${report.hocPhan}_${moment().format('HHmm_DDMM')}.xlsx`);
            messageApi.success({ content: 'Tạo Link thành công!', key: 'exportExcel', duration: 3 });
        } catch (err) { messageApi.error({ content: 'Không thể tạo file Excel hoặc liên kết báo cáo. Vui lòng thử lại.', key: 'exportExcel' }); }
    };

    // ── Tải xuống toàn bộ PDF (1 lớp - 1 kỳ) ────────────────────────────────

    const sanitizeFileName = (name) => String(name || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')  // bỏ dấu tiếng Việt
        .replace(/đ/gi, 'd')
        .replace(/[^a-zA-Z0-9_\- ]/g, '')
        .trim().replace(/\s+/g, '_');

    const handleDownloadAllPDFs = async (report) => {
        const key = report.key;
        setDownloadingAll(prev => new Set(prev).add(key));
        messageApi.loading({ content: `Đang tổng hợp dữ liệu lớp ${report.className}...`, key: 'zipAll', duration: 0 });
        try {
            // ── 1. Tính toán dữ liệu — dùng đúng công thức GPA như Export Excel ──
            const {students, readStudent, currentReportSnap, dbOverviewText} = await readPeriod(report, allUsers);
            const studentsFullData = [];   // dùng để render từng PDF cá nhân
            const studentsStats    = [];   // dùng để render PDF tổng quan lớp

            for (const student of students) {
                const {summary, dailyRecords, gradeList, studentCapstone, totalSessions, attendanceRate,
                    absentCount, presentCount, avgAsmScore, hasAsm, capstoneScore, exam1Score, exam2Score,
                    stage, w, gpa10} = readStudent(student.key);
                const periodicReport = currentReportSnap?.periodicStudentReports?.[student.key] || null;

                studentsStats.push({
                    name: student.displayName, gpa: formatMark(gpa10),
                    capstoneScore: w.cap > 0 ? (capstoneScore ?? '—') : "-", attendanceRate, absentCount,
                    avgAsm: hasAsm ? formatMark(avgAsmScore) : "-",
                    exam1: (w.exam1 || w.examTotal) > 0 ? formatMark(exam1Score) : "-",
                    exam2: w.exam2 > 0 ? formatMark(exam2Score) : "-",
                    stage, hasAsm, weights:w,
                });

                studentsFullData.push({
                    studentInfo: { displayName: student.displayName, email: student.email, key: student.key },
                    classInfo: {
                        attendanceRequired: report.attendanceRequired, className: report.className, subjectName: report.subjectName,
                        teacherName: report.teacherName, hocPhan: report.hocPhan,
                        buoi: report.sessionBuoi, exportDate: moment().format('DD/MM/YYYY'),
                    },
                    stats: { attendanceRate, absentCount, presentCount, totalSessions },
                    reportData: dailyRecords,
                    periodicSummary: periodicReport,
                    gradeList,
                    finalSummary: summary,
                    capstoneData: studentCapstone,
                });
            }

            // ── 2. Render PDF tổng quan lớp ──────────────────────────────────
            messageApi.loading({ content: 'Đang tạo PDF tổng quan lớp...', key: 'zipAll', duration: 0 });
            const classInfoForOverview = {
                attendanceRequired: report.attendanceRequired, className: report.className, subjectName: report.subjectName,
                teacherName: report.teacherName, hocPhan: report.hocPhan,
                buoi: report.sessionBuoi, exportDate: moment().format('DD/MM/YYYY'),
            };
            const [{ pdf }, { default: ClassReportPDFDocument }, { default: ReportPDFDocument }, { default: JSZip }] = await Promise.all([
                import('@react-pdf/renderer'), import('../components/ClassReportPDFDocument'),
                import('../components/ReportPDFDocument'), import('jszip'),
            ]);
            const classBlob = await pdf(
                <ClassReportPDFDocument classInfo={classInfoForOverview} studentsStats={studentsStats.sort((a,b)=>a.name.localeCompare(b.name))} overviewText={dbOverviewText} />
            ).toBlob();

            // ── 3. Render từng PDF cá nhân (tuần tự — tránh memory spike) ────
            const zip = new JSZip();
            const folderName = `${sanitizeFileName(report.className)}-HP${report.hocPhan}`;
            const root = zip.folder(folderName);
            root.file(`BaoCaoLop_${sanitizeFileName(report.className)}.pdf`, classBlob);
            const personalFolder = root.folder('CaNhan');

            for (let i = 0; i < studentsFullData.length; i++) {
                const sData = studentsFullData[i];
                messageApi.loading({ content: `Đang tạo PDF (${i + 1}/${studentsFullData.length}): ${sData.studentInfo.displayName}...`, key: 'zipAll', duration: 0 });
                const portrait = await readReportStudentPortrait(key, sData.studentInfo.key).catch(error => {
                    throw new Error(`Chưa tải được ảnh của ${sData.studentInfo.displayName}. ${error.message}`);
                });
                const [studentSignature, detailed] = await Promise.all([
                    readReportSignature(sData.studentInfo.key, key, sData.periodicSummary, report),
                    detailedGrades(key, sData.studentInfo.key, sData.gradeList),
                ]);
                const studentBlob = await pdf(
                    <ReportPDFDocument
                        studentInfo={{ ...sData.studentInfo, portrait }}
                        classInfo={sData.classInfo}
                        stats={sData.stats}
                        reportData={sData.reportData}
                        periodicSummary={{ ...sData.periodicSummary, studentSignature }}
                        finalSummary={sData.finalSummary}
                        capstoneData={sData.capstoneData}
                        gradeList={detailed}
                        allUsers={allUsers}
                    />
                ).toBlob();
                personalFolder.file(`${sanitizeFileName(sData.studentInfo.displayName)}.pdf`, studentBlob);
            }

            // ── 4. Xuất file ZIP ──────────────────────────────────────────────
            messageApi.loading({ content: 'Đang nén file ZIP...', key: 'zipAll', duration: 0 });
            const zipBlob = await zip.generateAsync({ type: 'blob' });
            const url = URL.createObjectURL(zipBlob);
            const a = document.createElement('a');
            a.href = url; a.download = `${folderName}.zip`;
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
            URL.revokeObjectURL(url);

            messageApi.success({ content: `✅ Đã tải xuống ${studentsFullData.length + 1} file PDF!`, key: 'zipAll', duration: 3 });
        } catch (err) {
            console.error(err);
            messageApi.error({ content: 'Lỗi khi tạo file ZIP: ' + err.message, key: 'zipAll', duration: 4 });
        } finally {
            setDownloadingAll(prev => { const next = new Set(prev); next.delete(key); return next; });
        }
    };

    // ── Open class overview ───────────────────────────────────────────────────
    const handleOpenClassOverview = async (report) => {
        messageApi.loading({ content: 'Đang tổng hợp dữ liệu lớp...', key: 'loadClassOverview' });
        try {
            const {students, readStudent, dbOverviewText:savedOverviewText} = await readPeriod(report, allUsers);
            const studentsStats = students.map(student => {
                const {attendanceRate, absentCount, avgAsmScore, hasAsm, capstoneScore,
                    exam1Score, exam2Score, stage, w, gpa10} = readStudent(student.key);
                return {
                    id: student.key,
                    name: student.displayName,
                    gpa: formatMark(gpa10),
                    capstoneScore: w.cap > 0 ? (capstoneScore ?? '—') : "-",
                    attendanceRate, absentCount,
                    avgAsm: hasAsm ? formatMark(avgAsmScore) : "-",
                    exam1: (w.exam1 || w.examTotal) > 0 ? formatMark(exam1Score) : "-",
                    exam2: w.exam2 > 0 ? formatMark(exam2Score) : "-",
                    hasAsm, stage, weights: w,
                };
            });

            setOverviewData({
                lessonId: report.key,
                classInfo: { hocPhan: report.hocPhan, buoi: report.sessionBuoi, className: report.className, teacherName: report.teacherName, subjectName: report.subjectName, exportDate: moment().format('DD/MM/YYYY') },
                studentsStats: studentsStats.sort((a, b) => a.name.localeCompare(b.name))
            });
            setOverviewText(savedOverviewText);
            messageApi.success({ content: 'Đã tổng hợp bảng điểm!', key: 'loadClassOverview', duration: 2 });
            setIsOverviewModalOpen(true);
        } catch (e) { messageApi.error({ content: 'Lỗi tổng hợp dữ liệu', key: 'loadClassOverview' }); }
    };

    // ── AI generate class overview ────────────────────────────────────────────
    const handleGenerateClassOverviewAI = async () => {
        if (!overviewData?.studentsStats) return;
        setLoadingOverviewAI(true);
        messageApi.info("AI đang phân tích năng lực cả lớp...");
        try {
            const stats = overviewData.studentsStats;
            const excellent  = stats.filter(s => parseFloat(s.gpa) >= 8.5).length;
            const good       = stats.filter(s => parseFloat(s.gpa) >= 7.0 && parseFloat(s.gpa) < 8.5).length;
            const poor       = stats.filter(s => parseFloat(s.gpa) < 5.0 || s.absentCount > 2).length;
            const studentStr = stats.map(s => `- ${s.name}: GPA: ${s.gpa}, B.Tập: ${s.avgAsm}, Bài thi: ${s.exam1}, Thi2: ${s.exam2}, Đồ án: ${s.capstoneScore}, C.Cần: ${s.attendanceRate == null ? 'Chưa điểm danh' : s.attendanceRate + '%'}, Vắng: ${s.absentCount}`).join('\n');
            const prompt = `
Đóng vai trò giáo viên bộ môn ${overviewData.classInfo.subjectName}. Viết BÁO CÁO TỔNG QUAN cho lớp ${overviewData.classInfo.className} (${stats.length} em).
DỮ LIỆU: Xuất sắc: ${excellent} em, Khá: ${good} em, Yếu/Vắng nhiều: ${poor} em.
Bảng điểm:\n${studentStr}
YÊU CẦU: Hoàn toàn Tiếng Việt. Dùng HTML (<b>,<i>,<ul><li>,<p>). KHÔNG dùng Markdown. Độ dài 250-350 từ, không dài hơn.
CẤU TRÚC CỐ ĐỊNH (đúng 4 mục, đúng thứ tự): I. TÌNH HÌNH CHUNG · II. PHÂN TÍCH NĂNG LỰC · III. ĐỒ ÁN CUỐI KHÓA (nếu có) · IV. ĐỊNH HƯỚNG & KHUYẾN NGHỊ
TÔNG VĂN — QUAN TRỌNG: Đánh giá khách quan, cân bằng — không khen quá đà (tránh "xuất sắc vượt trội", "hoàn hảo"), không chê quá đà (tránh "yếu kém", "đáng lo ngại"). Nêu đúng thực tế qua số liệu, góp ý mang tính xây dựng.`;
            const text = sanitizeAIHtml(await callClaude(prompt, 2048));
            setOverviewText(text);
            messageApi.success("AI phân tích xong! Nhớ bấm LƯU BÁO CÁO.");
        } catch (e) { messageApi.error("Lỗi AI: " + e.message); } finally { setLoadingOverviewAI(false); }
    };

    const openPersonal = report => {
        setSelectedReport(report);
        setStudentQuery('');
        setStudentFilter('all');
        setSignatureFilter('all');
        setCheckedStudents(new Set());
        setStudentsInClass([]);
        loadStudentDataForReport(report);
    };

    const published = studentsInClass.filter(student => studentStatus(studentReportsData.get(student.key)) === 'published').length;
    const nameQuery = studentQuery.trim().toLocaleLowerCase('vi');
    const candidateRows = studentsInClass.filter(student =>
        (!nameQuery || [student.displayName, student.email].some(value => value?.toLocaleLowerCase('vi').includes(nameQuery))) &&
        (studentFilter === 'all' || studentStatus(studentReportsData.get(student.key)) === studentFilter)
    ).map(student => {
        const report = studentReportsData.get(student.key);
        return { student, status: studentStatus(report), signature: getStudentSignature(report, receipts?.get(student.key), selectedReport) };
    });
    const isSignatureFiltered = signatureFilter !== 'all';
    const matchingRows = candidateRows.filter(({ signature }) => !isSignatureFiltered || signature.state === signatureFilter);
    const showReminderSelection = signatureFilter === 'unsigned' && hasRole(['admin', 'teacher']);
    const checkedIds = showReminderSelection ? matchingRows.map(({ student }) => student.key).filter(id => checkedStudents.has(id)) : [];
    const pendingReceipts = isSignatureFiltered && candidateRows.some(({ signature }) => signature.state === 'loading');
    const unverifiedReceipts = isSignatureFiltered
        ? candidateRows.filter(({ signature }) => signature.state === 'unverified').length : 0;
    const emptyRosterMessage = !studentsInClass.length ? 'Lớp này chưa có học viên'
        : !isSignatureFiltered ? 'Không tìm thấy học viên phù hợp'
            : signatureFilter === 'automatic' ? 'Không có báo cáo tự xác nhận trong kết quả lọc'
            : signatureFilter === 'signed' ? 'Không thấy học viên đã xác nhận trong kết quả lọc'
                : 'Không thấy học viên chưa xác nhận trong kết quả lọc';

    if (loading || !allUsers) return <div className="report-page report-loading" role="status">
        <Spin /> Đang tải dữ liệu báo cáo…
    </div>;

    if (isOverviewModalOpen && overviewData) {
        const { classInfo, studentsStats } = overviewData;
        const gradedRows = studentsStats.filter(r => Number.isFinite(parseFloat(r.gpa)));
        const average = gradedRows.length
            ? (gradedRows.reduce((sum, row) => sum + Number(row.gpa), 0) / gradedRows.length).toFixed(2)
            : '—';
        return <FullscreenPanel className="report-page report-workspace" role="region" aria-label="Đánh giá lớp">
            {contextHolder}
            <header className="report-workbar">
                <div className="report-workbar-inner">
                    <Button icon={<ArrowLeftOutlined />} onClick={() => setIsOverviewModalOpen(false)} disabled={savingOverview || loadingOverviewAI}>Quay lại</Button>
                    <ReportBrand />
                    <div className="report-heading">
                        <p className="report-eyebrow"><BarChartOutlined aria-hidden="true" /> Đánh giá lớp</p>
                        <h1>{classInfo.className}</h1>
                        <p>{classInfo.subjectName} · Học phần {classInfo.hocPhan}</p>
                    </div>
                    <div className="report-actions">
                        <PdfExportButton
                            className="report-pdf-action" icon={<DownloadOutlined />}
                            loadDocument={() => import('../components/ClassReportPDFDocument')}
                            documentProps={{ classInfo, studentsStats, overviewText }}
                            fileName={`TongKet_${classInfo.className}_HP${classInfo.hocPhan}.pdf`} />
                        <Button type="primary" icon={<SaveOutlined />} loading={savingOverview} disabled={loadingOverviewAI} onClick={handleSaveOverview}>Lưu báo cáo</Button>
                    </div>
                </div>
            </header>
            <div className="report-container report-workbody">
                <ReportStats items={[
                    [TeamOutlined, 'Sĩ số', studentsStats.length],
                    [BarChartOutlined, 'GPA trung bình', average],
                    [TrophyOutlined, 'Xuất sắc (≥ 8,5)', studentsStats.filter(row => Number(row.gpa) >= 8.5).length, 'green'],
                    [WarningOutlined, 'Cần hỗ trợ', studentsStats.filter(row => Number(row.gpa) < 5 || row.absentCount > 2).length, 'amber'],
                ]} />
                <div className="report-overview-grid">
                    <section className="report-surface report-class-scores">
                        <div className="report-section-heading">
                            <div className="report-title-group"><ReportIcon icon={BarChartOutlined} /><h2>Bảng điểm lớp</h2></div>
                        </div>
                        <Table className="report-score-table" dataSource={studentsStats} size="small" rowKey="id"
                            pagination={{ pageSize: 12, showSizeChanger: false, hideOnSinglePage: true }}
                            scroll={{ x: 'max-content', y: 'min(49dvh, 630px)' }}
                            columns={(() => {
                                const buoiNum = overviewData.classInfo?.buoi || 12;
                                const isFinal = buoiNum >= 10;
                                const hasExam2 = buoiNum === 9;
                                const classHasAsm = overviewData.studentsStats.some(s => s.hasAsm);
                                const cols = [
                                    { title: 'Học viên', dataIndex: 'name', key: 'name', render: t => <strong>{t}</strong> },
                                    { title: 'Chuyên cần', dataIndex: 'attendanceRate', key: 'att', align: 'center', render: v => v == null ? 'Chưa điểm danh' : <span style={{ fontWeight: 700, color: v >= 80 ? '#176241' : '#a52339' }}>{v}%</span> },
                                    { title: 'Vắng', dataIndex: 'absentCount', key: 'abs', align: 'center', render: v => <span style={{ fontWeight: 700, color: v > 2 ? '#a52339' : '#526784' }}>{v} buổi</span> },
                                ];
                                if (classHasAsm) {
                                    cols.push({ title: 'BT (TB)', dataIndex: 'avgAsm', key: 'asm', align: 'center', render: v => <span style={{ fontWeight: 700 }}>{v}</span> });
                                }
                                cols.push({ title: hasExam2 ? 'Thi lần 1' : 'Bài thi', dataIndex: 'exam1', key: 'exam1', align: 'center', render: v => <span style={{ fontWeight: 700 }}>{v}</span> });
                                if (hasExam2) {
                                    cols.push({ title: 'Thi lần 2', dataIndex: 'exam2', key: 'exam2', align: 'center', render: v => <span style={{ fontWeight: 700 }}>{v}</span> });
                                }
                                if (isFinal) {
                                    cols.push({ title: 'Đồ án', dataIndex: 'capstoneScore', key: 'cap', align: 'center', render: v => <span style={{ fontWeight: 700, color: '#8b5cf6' }}>{v}</span> });
                                }
                                cols.push({
                                    title: 'GPA', dataIndex: 'gpa', key: 'gpa', align: 'center',
                                    render: v => {
                                        if (!Number.isFinite(parseFloat(v))) return 'Chưa đủ điểm';
                                        const cfg = convertGradeToGPA(parseFloat(v));
                                        return (
                                            <span style={{ fontWeight: 700, color: '#172c48', background: cfg.bg, borderRadius: 50, padding: '2px 10px', fontSize: 13 }}>
                                                {v} <span style={{ fontSize: 11 }}>({cfg.letter})</span>
                                            </span>
                                        );
                                    }
                                });
                                return cols;
                            })()}
                        />
                    </section>
                    <section className="report-surface report-editor report-class-editor">
                        <div className="report-section-heading">
                            <div className="report-title-group">
                                <ReportIcon icon={MessageOutlined} />
                                <div><h2>Nhận xét chung</h2><p>{classInfo.teacherName} · {classInfo.exportDate}</p></div>
                            </div>
                            <Button icon={<RobotOutlined />} onClick={handleGenerateClassOverviewAI} loading={loadingOverviewAI} disabled={savingOverview}>AI phân tích</Button>
                        </div>
                        <div className="report-editor-body">
                            <RichTextEditor value={overviewText} onChange={setOverviewText} height={250} ariaLabel="Nhận xét chung"
                                placeholder="Nhập nhận xét và định hướng cho lớp…" />
                        </div>
                    </section>
                </div>
            </div>
        </FullscreenPanel>;
    }

    return <div className="report-page">
        {contextHolder}
        <div className="report-container report-dashboard">
            {!selectedReport && <div className="report-dashboard-bar">
                <nav className="report-tabs" aria-label="Mục báo cáo">
                    <Button type="text" aria-pressed={activeMainTab === 'reports'}
                        icon={<ProfileOutlined aria-hidden="true" />} onClick={() => setActiveMainTab('reports')}>Theo kỳ</Button>
                    <Button type="text" aria-pressed={activeMainTab === 'curriculum'}
                        icon={<BookOutlined aria-hidden="true" />} onClick={() => setActiveMainTab('curriculum')}>Nội dung học phần</Button>
                </nav>
                {activeMainTab === 'reports' && <dl className="report-dashboard-stats">
                    {[
                        [AuditOutlined, 'Kỳ hoàn tất', summaryStats.done, 'green'],
                        [ClockCircleOutlined, 'Kỳ còn nhận xét', summaryStats.pending, 'amber'],
                        [FileTextOutlined, 'Nhận xét đã công bố', `${summaryStats.doneStudents}/${summaryStats.totalStudents}`],
                    ].map(([Icon, label, value, tone]) => (
                        <div key={label} data-tone={tone}>
                            <dt><Icon aria-hidden="true" /> {label}</dt><dd>{value}</dd>
                        </div>
                    ))}
                </dl>}
            </div>}

            {activeMainTab === 'curriculum' ? <>
                <section className="report-surface report-curriculum">
                    <div className="report-section-heading"><div className="report-title-group"><ReportIcon icon={BookOutlined} /><h2>Nội dung học phần</h2></div></div>
                    <div className="report-filters">
                        <Select aria-label="Lớp học" placeholder="Chọn lớp" value={currClassId}
                            options={allClasses.map(item => ({ value: item.key, label: item.className }))}
                            onChange={value => { setCurrClassId(value); handleLoadCurriculum(value, currHocPhan); }} />
                        <Select aria-label="Học phần" value={currHocPhan}
                            options={Array.from({ length: 12 }, (_, i) => ({ value: i + 1, label: `Học phần ${i + 1}` }))}
                            onChange={value => { setCurrHocPhan(value); if (currClassId) handleLoadCurriculum(currClassId, value); }} />
                        <input ref={uploadExcelRef} type="file" accept=".xlsx,.xls" hidden onChange={handleUploadExcel} />
                        <div className="report-actions">
                            <Button icon={<FileExcelOutlined />} loading={loadingCurriculum} disabled={!currClassId}
                                onClick={() => uploadExcelRef.current?.click()}>Nhập Excel</Button>
                            <Button type="primary" icon={<SaveOutlined />} loading={savingCurriculum}
                                disabled={!currClassId || loadingCurriculum} onClick={handleSaveCurriculum}>Lưu nội dung</Button>
                        </div>
                    </div>
                </section>
                <Spin spinning={loadingCurriculum}>
                    {[
                        [12, 'Toàn học phần', currStage3DaHoc, setCurrStage3DaHoc, currStage3SapHoc, setCurrStage3SapHoc],
                    ].map(([session, span, studied, setStudied, upcoming, setUpcoming]) => <section key={session} className="report-surface report-curriculum">
                        <div className="report-section-heading"><h2>Nội dung học phần</h2><p>{span}</p></div>
                        <div className="report-curriculum-fields">
                            <label>Kiến thức đã học<Input.TextArea disabled={!currClassId || loadingCurriculum} rows={4} value={studied} onChange={event => setStudied(event.target.value)} /></label>
                            <label>Kiến thức sắp học<Input.TextArea disabled={!currClassId || loadingCurriculum} rows={4} value={upcoming} onChange={event => setUpcoming(event.target.value)} /></label>
                        </div>
                    </section>)}
                </Spin>
                <p className="report-help">Nhập từ sheet “Kiến Thức Theo Kỳ”. Nội dung đã lưu sẽ điền vào đánh giá cuối kỳ.</p>
            </> : !selectedReport ? (
                <section className="report-surface report-periods cd-stable-search" aria-label="Báo cáo học phần">
                    <div className="report-filters">
                        <Input prefix={<SearchOutlined />} aria-label="Tìm lớp hoặc môn học" placeholder="Tìm lớp hoặc môn học"
                            {...searchInput} allowClear />
                        <Select aria-label="Lớp học" placeholder="Tất cả lớp" allowClear value={filterClassId} onChange={setFilterClassId} options={classOptions} />
                        <Select aria-label="Học phần" placeholder="Tất cả học phần" allowClear value={filterHocPhan} onChange={setFilterHocPhan} options={hocPhanOptions} />
                        <Button disabled={!(searchText || filterClassId || filterHocPhan )}
                            onClick={handleClearFilters}>Xóa bộ lọc</Button>
                        <p className="report-result-count cd-search-count" role="status">
                            {filteredReports.length}/{visibleReports.length} kỳ
                        </p>
                    </div>
                    {hiddenInactiveCount > 0 && <label className="report-inactive">
                        <input type="checkbox" checked={showInactive} onChange={event => setShowInactive(event.target.checked)} />
                        Hiện học viên bảo lưu hoặc nghỉ học
                    </label>}
                    {filteredReports.length > 0 ? <>
                        <div className="report-period-row report-period-columns" aria-hidden="true">
                            <span>Lớp học</span><span>Kỳ đánh giá</span><span>Tiến độ công bố</span><span>Thao tác</span>
                        </div>
                        <ul className="report-rows">{filteredReports.map(record => <ReportRow key={record.key}
                            record={record} practiceClass={allClasses.some(classroom => classroom.key === record.classId && classroom.attendanceRequired === false)} onSelectReport={openPersonal} onOpenOverview={handleOpenClassOverview}
                            onExportExcel={handleExportExcelLinks} onDownloadAll={handleDownloadAllPDFs} downloading={downloadingAll.has(record.key)} />)}</ul>
                    </>
                        : practiceClassId ? <ContentEmpty description="Xem tiến độ bài tập và bài thi trong sổ điểm lớp">
                            <Link to={`/gradebook?classId=${encodeURIComponent(practiceClassId)}`}>Mở sổ điểm lớp</Link>
                        </ContentEmpty>
                        : <ContentEmpty description={visibleReports.length ? 'Không tìm thấy kỳ báo cáo phù hợp' : 'Chưa có kỳ báo cáo'} />}
                </section>
            ) : <>
                <header className="report-personal-heading">
                    <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => { setSelectedReport(null); setStudentsInClass([]); fetchReports(); }}>
                        Báo cáo học phần
                    </Button>
                    <div className="report-heading">
                        <h2>Đánh giá cá nhân · {selectedReport.className}</h2>
                        <p>{selectedReport.subjectName} · Học phần {selectedReport.hocPhan} · {reportDate(selectedReport.date)}</p>
                    </div>
                    <EducationMailButton kind="report" resourceId={selectedReport.key} disabled={loadingStudents || !published}>Gửi email báo cáo</EducationMailButton>
                    {selectedPracticeReport ? <Link to={`/gradebook?classId=${encodeURIComponent(selectedReport.classId)}`}>Sổ điểm lớp</Link>
                        : <Button icon={<BarChartOutlined />} onClick={() => handleOpenClassOverview(selectedReport)}>Đánh giá lớp</Button>}
                </header>
                <ReportRoster actions={!loadingStudents && <ReportProgress published={published} total={studentsInClass.length} />}
                    filters={<>
                        <Input prefix={<SearchOutlined />} allowClear aria-label="Tìm học viên" placeholder="Tìm tên hoặc email"
                            value={studentQuery} onChange={event => { setStudentQuery(event.target.value); setCheckedStudents(new Set()); }} />
                        <Select aria-label="Trạng thái đánh giá" value={studentFilter}
                            onChange={value => { setStudentFilter(value); setCheckedStudents(new Set()); }} options={[
                            { value: 'all', label: 'Mọi trạng thái' },
                            ...Object.entries(studentStatusLabels).map(([value, label]) => ({ value, label })),
                        ]} />
                        <Select aria-label="Lọc theo trạng thái xác nhận" value={signatureFilter}
                            onChange={value => { setSignatureFilter(value); setCheckedStudents(new Set()); }} options={signatureFilters} />
                        {showReminderSelection && matchingRows.length > 0 &&
                            <Button type="primary" icon={<MailOutlined />} disabled={!checkedIds.length || loadingStudents}
                                onClick={() => setReminderStudents(checkedIds)}>
                                Gửi email nhắc xác nhận{checkedIds.length > 0 && ` (${checkedIds.length})`}
                            </Button>}
                    </>}>
                    {!loadingStudents && (pendingReceipts || unverifiedReceipts > 0) &&
                        <p className="report-signature-filter-status report-help" role="status">
                            {pendingReceipts && 'Đang kiểm tra trạng thái xác nhận. '}
                            {unverifiedReceipts > 0 && `Chưa xác minh được trạng thái xác nhận của ${unverifiedReceipts} học viên.`}
                        </p>}
                    {loadingStudents ? <div className="report-loading" role="status"><Spin /> Đang tải học viên…</div>
                        : matchingRows.length ? <div className="report-student-table" role="region" aria-label="Danh sách báo cáo học viên" tabIndex={0}>
                            <table aria-label="Báo cáo học viên">
                                <thead><tr>
                                    {showReminderSelection && <th scope="col" className="report-selection-column">
                                        <Checkbox aria-label="Chọn tất cả học viên chưa xác nhận đang hiển thị"
                                            checked={checkedIds.length === matchingRows.length}
                                            indeterminate={checkedIds.length > 0 && checkedIds.length < matchingRows.length}
                                            onChange={event => setCheckedStudents(new Set(event.target.checked
                                                ? matchingRows.map(({ student }) => student.key) : []))} />
                                    </th>}
                                    {['Học viên', 'Công bố', 'Trạng thái xác nhận', 'Thời gian xác nhận', 'Thao tác'].map(label => <th scope="col" key={label}>{label}</th>)}
                                </tr></thead>
                                <tbody>{matchingRows.map(({ student, status, signature }) => <StudentReportRow
                                    key={`${selectedReport.key}:${student.key}`} student={student} lessonId={selectedReport.key}
                                    status={status} signature={signature} canWrite={hasRole(['admin', 'teacher'])}
                                    selection={showReminderSelection ? {
                                        checked: checkedStudents.has(student.key),
                                        onChange: event => {
                                            const checked = event.target.checked;
                                            setCheckedStudents(current => {
                                                const next = new Set(current);
                                                if (checked) next.add(student.key); else next.delete(student.key);
                                                return next;
                                            });
                                        },
                                    } : undefined}
                                    onWrite={record => {
                                        setModalParams({ ...selectedReport, studentId: record.key, studentName: record.displayName });
                                        setIsWriteModalOpen(true);
                                    }}
                                    onView={record => {
                                        setModalParams({ key: selectedReport.key, studentId: record.key });
                                        setIsViewModalOpen(true);
                                    }} />)}</tbody>
                            </table>
                        </div>
                            : !pendingReceipts && <ContentEmpty description={emptyRosterMessage} />}
                </ReportRoster>
                {reminderStudents && <EducationMailDialog kind="reportSignatureReminder"
                    resourceId={selectedReport.key} initialStudentIds={reminderStudents}
                    onClose={() => { setReminderStudents(null); setCheckedStudents(new Set()); }} />}
                {isWriteModalOpen && (
                    <FinalEvaluationModal
                        open={isWriteModalOpen}
                        onCancel={() => { setIsWriteModalOpen(false); loadStudentDataForReport(selectedReport); }}
                        reportParams={modalParams}
                        onReportPublished={() => { setIsWriteModalOpen(false); loadStudentDataForReport(selectedReport); }}
                        allUsers={allUsers}
                        onViewReport={async (student, periodicSummary) => {
                            try {
                                const [portrait, studentSignature, period, { pdf }, { default: ReportPDFDocument }] = await Promise.all([
                                    readReportStudentPortrait(modalParams.key, student.key),
                                    readReportSignature(student.key, modalParams.key, periodicSummary, modalParams),
                                    readPeriod({...modalParams, studentIds:[student.key]}, [student]),
                                    import('@react-pdf/renderer'), import('../components/ReportPDFDocument'),
                                ]);
                                const {summary, dailyRecords, gradeList, studentCapstone, attendanceRate,
                                    presentCount, absentCount} = period.readStudent(student.key);
                                const blob = await pdf(<ReportPDFDocument
                                    studentInfo={{...student, portrait}}
                                    classInfo={{...modalParams, buoi:modalParams.sessionBuoi}}
                                    stats={{attendanceRate, presentCount, absentCount}}
                                    reportData={dailyRecords} gradeList={await detailedGrades(modalParams.key, student.key, gradeList)}
                                    finalSummary={summary} capstoneData={studentCapstone}
                                    periodicSummary={{...periodicSummary, studentSignature}}
                                    allUsers={allUsers} />).toBlob();
                                window.open(URL.createObjectURL(blob), '_blank', 'noopener');
                            } catch (error) {
                                messageApi.error(error.message || 'Không thể tạo bản xem trước PDF.');
                            }
                        }}
                    />
                )}
                {isViewModalOpen && (
                    <EvaluationReportModal
                        open={isViewModalOpen}
                        onCancel={() => setIsViewModalOpen(false)}
                        lessonId={modalParams.key}
                        studentId={modalParams.studentId}
                        userRole={reportRole}
                        allUsers={allUsers}
                    />
                )}
            </>}
        </div>
    </div>;
}

export default ReportManagementPage;
