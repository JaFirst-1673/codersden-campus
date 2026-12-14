import { detailedGrades } from '../services/firebase/reportBreakdown';
import { WorkCriteria, ProjectCriteria } from './ReportCriteria';
import StudentReportLayout from './StudentReportLayout';
import { reportSignatureDate, teacherIssued } from '../utils/reportSignatureDate';
import { mark } from '../utils/reportPresentation';
import { gradeSnapshot, savedGrade } from '../utils/reportGrades';
import { loadGradeSources } from '../services/firebase/reportGrades';
import { externalUrl } from '../utils/externalUrl';
import { listLearnerCapstoneSubmissions } from '../services/firebase/capstoneLearner';
import { LEARNER_ASSIGNMENTS } from '../services/firebase/assignmentAccess';
import ContentEmpty from './common/ContentEmpty';

import { learnerLessonsPath } from '../services/firebase/learnerLessons';
import { LEARNER_EXAMS, listLearnerExamResults } from '../services/firebase/examAccess';
import { readReportSignature, signLearnerReport } from '../services/firebase/reportSignature';
import ReportSignatures from './ReportSignatures';
import { readReportStudentPortrait } from '../services/firebase/profileAvatar';
/* --- File: src/components/EvaluationReportModal.js (AURORA UI & CAPSTONE) --- */
import React, { useState, useEffect, useMemo } from "react";
import { Alert, Modal, Button, Typography, Spin, Tag, message, Table } from "antd";
import { CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { DownloadOutlined, ClockCircleOutlined, FileTextOutlined } from '../theme/outlinedIcons';
import { db } from "../firebaseConfig";
import { collection, query, where, getDocs, doc, getDoc } from "firebase/firestore";
import moment from "moment";
import { saveAs } from "file-saver";
import PublishedRichText from "./PublishedRichText";
import {
  TekyReportHeader, TekyReportSection, TekyReportTrend,
} from "./TekyReport";

const { Text } = Typography;

const getStatusTag = (status) => {
  const mapping = {
    present: { label: "Có mặt", color: "#166534", bg: "#dcfce7", icon: <CheckCircleOutlined /> },
    late: { label: "Đi trễ", color: "#92400e", bg: "#fef3c7", icon: <ClockCircleOutlined /> },
    absent: { label: "Vắng mặt", color: "#991b1b", bg: "#fee2e2", icon: <CloseCircleOutlined /> },
    with_permission: { label: "Nghỉ phép", color: "#3730a3", bg: "#e0e7ff", icon: <FileTextOutlined /> },
    default: { label: "N/A", color: "#475569", bg: "#f1f5f9", icon: null },
  };
  const info = mapping[status] || mapping.default;
  return (
    <Tag 
      style={{ background: info.bg, color: info.color, border: 'none', borderRadius: 50, padding: '4px 12px', fontWeight: 700 }} 
      icon={info.icon}
    >
      {info.label}
    </Tag>
  );
};

const lookupName = (id, list) => {
  const item = list?.find((item) => item.key === id);
  return item ? item.displayName || item.subjectName || item.className : id;
};

const calculateAverageScore = (scores) => {
  if (!scores || scores.length === 0) return 0;
  const validScores = scores.filter((s) => typeof s === "number");
  if (validScores.length === 0) return 0;
  const sum = validScores.reduce((acc, s) => acc + s, 0);
  return (sum / validScores.length).toFixed(2);
};

function EvaluationReportModal({ open, onCancel, studentId, lessonId, userRole, allUsers }) {
  const [signature, setSignature] = useState(null);
  const [signatureLoading, setSignatureLoading] = useState(false);
  const [signatureError, setSignatureError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [signing, setSigning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [exportingPDF, setExportingPDF] = useState(false);
  const [reportData, setReportData] = useState([]);
  const [classInfo, setClassInfo] = useState(null);
  const [isPublished, setIsPublished] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const [periodicSummary, setPeriodicSummary] = useState(null);
  const [internalSubjects, setInternalSubjects] = useState([]);
  const [currentLesson, setCurrentLesson] = useState(null);
  const [detailError, setDetailError] = useState(false);
  const [allGrades, setAllGrades] = useState([]);
  const [capstoneData, setCapstoneData] = useState(null);
  const [finalSummary, setFinalSummary] = useState(null);

  const studentInfo = useMemo(() => allUsers.find((u) => u.key === studentId), [allUsers, studentId]);

  const stats = useMemo(() => {
    const scores = [];
    let absentCount = 0;
    let presentOrLateCount = 0;
    reportData.forEach((item) => {
      if (typeof item.score === "number") {
        scores.push(item.score);
      }
      if (['absent', 'with_permission', 'excused'].includes(item.attendance)) {
        absentCount++;
      } else if (item.attendance === "present" || item.attendance === "late") {
        presentOrLateCount++;
      }
    });
    const totalSessions = reportData.length;
    const presentRate = totalSessions > 0 ? (presentOrLateCount / totalSessions) * 100 : 0;
    return {
      avgScore: calculateAverageScore(scores),
      absentCount,
      presentRate: presentRate.toFixed(0),
    };
  }, [reportData]);

  useEffect(() => {
    if (!open || !studentId || !lessonId) return;
    let active = true;
    setLoading(true);
    setLoadError("");
    setDetailError(false);
    setPeriodicSummary(null);

    const fetchReportData = async () => {
      try {
        const learnerView = ['student', 'parent'].includes(userRole);
        const lessonsPath = learnerView ? learnerLessonsPath(studentId) : 'lessons';
        const [lessonSnap, subjectsSnap] = await Promise.all([
          getDoc(doc(db, lessonsPath, lessonId)),
          getDocs(collection(db, "subjects")),
        ]);
        if (!active) return;
        if (!lessonSnap.exists()) {
          setLoadError("Không tìm thấy dữ liệu của kỳ báo cáo này.");
          return;
        }
        const lessonData = lessonSnap.data();
        const currentBuoi = lessonData.buoi || 0;
        const targetHocPhan = lessonData.hocPhan;
        const studentSpecificReport = lessonData.periodicStudentReports?.[studentId];
        if (learnerView && studentSpecificReport?.isPublished !== true) {
          setLoadError("Báo cáo này chưa được công bố.");
          return;
        }

        const classSnap = await getDoc(doc(db, "classes", lessonData.classId));
        if (!classSnap.exists()) throw new Error('Missing class');
        const frozen = savedGrade(studentSpecificReport);
        let snapshot = frozen && (studentSpecificReport.gradeSnapshot || {});
        if (!frozen) {
          const cls = where('classId','==',lessonData.classId);
          const history = await getDocs(query(collection(db, lessonsPath),cls));
          const lessons = history.docs.map(d=>({...d.data(),key:d.id}));
          let sources;
          if (!learnerView) {
            sources = await loadGradeSources(lessonData);
          } else {
            const rows = async (table,...filters) => (await getDocs(query(collection(db,table),cls,...filters))).docs.map(d=>({...d.data(),id:d.id}));
            const [assignments,exams,submissions,results,projects] = await Promise.all([
              rows(LEARNER_ASSIGNMENTS),rows(LEARNER_EXAMS),rows('submissions',where('studentId','==',studentId)),
              listLearnerExamResults(userRole==='parent', true),currentBuoi>=10 ? rows('capstone_projects',where('hocPhan','==',targetHocPhan)) : []
            ]);
            const project=projects[0];
            sources={classroom:classSnap.data(),assignments,exams,submissions,results:results.map(r=>({...r,studentId})),capstone:project?{project,submissions:await listLearnerCapstoneSubmissions(project.id)}:null};
          }
          snapshot = gradeSnapshot(lessonData,studentId,lessons,sources);
        }
        if (!active) return;
        setCurrentLesson(lessonData);
        setInternalSubjects(subjectsSnap.docs.map((doc) => ({ key: doc.id, ...doc.data() })));
        setClassInfo({ id: classSnap.id, ...classSnap.data() });
        setIsPublished(studentSpecificReport?.isPublished === true);
        setPeriodicSummary(studentSpecificReport || null);
        setReportData(snapshot.dailyRecords || []);
        const grades = snapshot.gradeList?.length ? snapshot.gradeList : studentSpecificReport?.attachedGrades || [];
        const detailed = await detailedGrades(lessonId, studentId, grades).catch(() => {
          if (active) setDetailError(true);
          return grades;
        });
        if (!active) return;
        setAllGrades(detailed);
        setFinalSummary(frozen || snapshot.finalSummary);
        setCapstoneData(snapshot.capstoneData || null);
      } catch (error) {
        if (active) {
          console.error(error);
          setLoadError("Chưa tải được dữ liệu báo cáo.");
        }
      } finally { if (active) setLoading(false); }
    };
    fetchReportData();
    return () => { active = false; };
  }, [open, studentId, lessonId, userRole, loadAttempt]);

  useEffect(() => {
    setSignature(null);
    setSignatureError('');
    setConfirmed(false);
    if (!open || periodicSummary?.isPublished !== true) {
      setSignatureLoading(false);
      return;
    }
    let active = true;
    setSignatureLoading(true);
    readReportSignature(studentId, lessonId, periodicSummary, currentLesson).then(value => {
      if (active) setSignature(value);
    }).catch(() => {
      if (active) setSignatureError('Chưa tải được xác nhận. Hãy thử mở lại báo cáo.');
    }).finally(() => {
      if (active) setSignatureLoading(false);
    });
    return () => { active = false; };
  }, [open, studentId, lessonId, periodicSummary, currentLesson]);

  async function confirmReport() {
    if (!confirmed || signing || userRole !== 'student' || !isPublished) return;
    setSigning(true);
    setSignatureError('');
    try {
      const value = await signLearnerReport(studentId, lessonId, periodicSummary, currentLesson);
      if (!value) throw new Error('Hãy mở lại báo cáo để xem trạng thái xác nhận mới nhất.');
      setSignature(value);
      setConfirmed(false);
      messageApi.success('Đã xác nhận báo cáo.');
    } catch (error) {
      setSignatureError(error.message || 'Chưa thể xác nhận báo cáo. Vui lòng thử lại.');
    } finally {
      setSigning(false);
    }
  }

  const hocPhan = currentLesson?.hocPhan || 1;
  const studentName = studentInfo?.displayName || "HocSinh";
  const pdfFileName = `BaoCao_HP${hocPhan}_${studentName.replace(/ /g, "_")}.pdf`;

  const pdfSummaryData = { 
      ...(isPublished ? periodicSummary : {}), 
      buoi: currentLesson?.buoi, 
      hocPhan: currentLesson?.hocPhan, 
      attachedGrades: allGrades 
  };

  const dailyColumns = [
    { 
        title: "Buổi", 
        dataIndex: "buoi", 
        key: "buoi", 
        width: 70, 
        align: "center", 
        render: (t) => <div style={{background: '#eff6ff', color: '#3b82f6', borderRadius: 8, padding: '4px 0', fontWeight: 700}}>B{t}</div> 
    },
    { 
        title: "Ngày", 
        dataIndex: "date", 
        key: "date", 
        width: 100, 
        render: (t) => <Text style={{fontWeight: 600, color: '#64748b'}}>{moment(t).format("DD/MM")}</Text> 
    },
    { 
        title: "Điểm danh", 
        dataIndex: "attendance", 
        key: "attendance", 
        width: 130, 
        align: "center", 
        render: (status) => getStatusTag(status === 'excused' ? 'with_permission' : status) 
    },
    {
      title: "Điểm", 
      dataIndex: "score", 
      key: "score", 
      width: 80, 
      align: "center",
      render: (s) => {
          let color = '#475569', bg = '#f1f5f9';
          if (typeof s === "number") {
              if (s >= 8) { color = '#166534'; bg = '#dcfce7'; }
              else if (s >= 5) { color = '#1d4ed8'; bg = '#dbeafe'; }
              else { color = '#991b1b'; bg = '#fee2e2'; }
          }
          return <div style={{ background: bg, color: color, borderRadius: 8, padding: '4px 0', fontWeight: 700 }}>{mark(s)}</div>;
      }
    },
    { 
        title: "Nhận xét", 
        dataIndex: "evaluation", 
        key: "evaluation", 
        render: html => <PublishedRichText value={html || "—"} /> 
    },
  ];

  const subjectName = classInfo?.subjectName || (classInfo && lookupName(classInfo.subjectId, internalSubjects));
  const gradeColumns = [
    { title: 'Tên bài', dataIndex: 'title', render: title => <strong>{title}</strong> },
    { title: 'Loại', dataIndex: 'type', width: 110 },
    { title: 'Hạn nộp', dataIndex: 'dueDate', width: 110, render: value => value && moment(value).isValid() ? moment(value).format('DD/MM/YYYY') : '—' },
    { title: 'Điểm', dataIndex: 'score', width: 90, align: 'center', render: mark },
  ];
  const practiceClass = classInfo?.attendanceRequired === false;
  const submission = capstoneData?.submission;
  const signingStatus = !isPublished ? 'Chưa công bố' : signatureLoading ? 'Đang tải xác nhận…'
    : signatureError ? 'Chưa xác minh' : signature?.automatic ? 'Tự xác nhận'
    : signature ? 'Đã xác nhận' : 'Chờ học sinh xác nhận';
  const canSign = isPublished && userRole === 'student' && !signature && !signatureLoading && !signatureError;
  const hasLearning = isPublished && (periodicSummary?.kienThucDaHoc || periodicSummary?.kienThucSapHoc);

  async function downloadPDF() {
    setExportingPDF(true);
    try {
      const [portrait, studentSignature, { pdf }, { default: ReportPDFDocument }] = await Promise.all([
        readReportStudentPortrait(lessonId, studentId),
        readReportSignature(studentId, lessonId, periodicSummary, currentLesson),
        import('@react-pdf/renderer'), import('./ReportPDFDocument'),
      ]);
      const document = <ReportPDFDocument studentInfo={{ ...studentInfo, portrait }} classInfo={{...classInfo, hocPhan, buoi: currentLesson?.buoi}} stats={stats}
        reportData={reportData} periodicSummary={{ ...pdfSummaryData, studentSignature }} internalSubjects={internalSubjects}
        allUsers={allUsers} finalSummary={practiceClass ? undefined : finalSummary} gradeList={allGrades} capstoneData={capstoneData} />;
      saveAs(await pdf(document).toBlob(), pdfFileName);
    } catch (error) {
      messageApi.error(error.message || 'Chưa tải được ảnh để tạo báo cáo PDF. Vui lòng thử lại.');
    } finally {
      setExportingPDF(false);
    }
  }

  return <>
    {contextHolder}
    <Modal className="teky-report-dialog" title={<span className="teky-report-dialog-label">Báo cáo cá nhân</span>}
      closable={false} open={open} onCancel={onCancel} width={1180} footer={null} style={{ top: 18 }} zIndex={1100}>
      <div className="teky-report">
        <TekyReportHeader>
          {!loading && !loadError && classInfo && studentInfo && (isPublished || !['student', 'parent'].includes(userRole)) &&
            <Button type="primary" icon={<DownloadOutlined aria-hidden="true" />} loading={exportingPDF} disabled={signing} onClick={downloadPDF}>
              {exportingPDF ? 'Đang tạo PDF…' : 'Tải PDF'}
            </Button>}
          <Button onClick={onCancel}>Đóng</Button>
        </TekyReportHeader>
        {loading ? <div className="teky-report-status" role="status"><Spin /> Đang tổng hợp dữ liệu…</div> :
          loadError ? <Alert type="error" showIcon message={loadError}
            action={<Button onClick={() => setLoadAttempt(attempt => attempt + 1)}>Thử lại</Button>} /> :
          classInfo && (!(['student', 'parent'].includes(userRole)) || isPublished) ? <StudentReportLayout
            key={lessonId + studentId} photoURL={studentInfo?.photoURL} name={studentInfo?.displayName || 'Học viên'} subject={subjectName}
            classroom={classInfo.className} moduleNumber={hocPhan} grades={allGrades} records={reportData}
            attendance={!practiceClass} summary={practiceClass ? undefined : finalSummary}
            status={signingStatus} canSign={canSign}
            byline={[classInfo.teacherName || periodicSummary?.publisherName, isPublished && reportSignatureDate(periodicSummary?.lastUpdated)].filter(Boolean).join(' · ')}
            feedback={isPublished && periodicSummary?.reviewContent && <PublishedRichText value={periodicSummary.reviewContent} />}
            work={(allGrades.length > 0 || Boolean(submission)) && <>
            {allGrades.length > 0 && <TekyReportSection id="preview-grades" title="Bài tập và bài thi">
              <Table dataSource={allGrades} columns={gradeColumns} pagination={false} size="small"
                scroll={{ x: 510 }} rowKey={(grade, index) => `${grade.title}-${index}`} />
              {detailError && <Alert type="warning" message="Chưa tải được điểm chi tiết. Hãy mở lại báo cáo để thử lại." />}
              <WorkCriteria grades={allGrades} />
            </TekyReportSection>}
            {submission && <TekyReportSection id="preview-project" title="Đồ án cuối học phần">
              <div className="teky-report-capstone">
                <strong>{capstoneData.project?.title || submission.projectName}</strong>
                <div className="teky-report-capstone-links">
                  {externalUrl(submission.linkDemo) && <Button href={externalUrl(submission.linkDemo)} target="_blank" rel="noopener noreferrer">Xem demo</Button>}
                  {externalUrl(submission.linkCode) && <Button href={externalUrl(submission.linkCode)} target="_blank" rel="noopener noreferrer">Mã nguồn</Button>}
                </div>
              </div>
              <p>{submission.groupScore != null && <>Điểm nhóm <b>{mark(submission.groupScore)}</b> · </>}
                Điểm cá nhân <b>{mark(finalSummary?.capstone ?? submission.teacherScoreTotal)}</b></p>
              <ProjectCriteria {...capstoneData} />
              {submission.teacherFeedback && <div className="teky-report-capstone-note"><PublishedRichText value={submission.teacherFeedback} /></div>}
            </TekyReportSection>}
            </>}
            history={(reportData.length > 0 || Boolean(hasLearning)) && <>
            <TekyReportTrend id="preview-trend" records={reportData} />
            {reportData.length > 0 && <TekyReportSection id="preview-history" title="Lịch sử học tập">
              <Table dataSource={reportData} columns={practiceClass ? dailyColumns.filter(column => column.key !== 'attendance') : dailyColumns} pagination={false} size="small" rowKey="key" scroll={{ x: 650 }} />
            </TekyReportSection>}
            {hasLearning && <TekyReportSection title="Nội dung học tập">
              {periodicSummary.kienThucDaHoc && <><h3>Kiến thức đã học</h3><div className="sr-knowledge">{periodicSummary.kienThucDaHoc}</div></>}
              {periodicSummary.kienThucSapHoc && <><h3>Nội dung sắp học</h3><div className="sr-knowledge">{periodicSummary.kienThucSapHoc}</div></>}
            </TekyReportSection>}
            </>}
            signature={isPublished && <ReportSignatures signature={signature} publishedAt={periodicSummary?.lastUpdated}
              teacherSigned={teacherIssued(periodicSummary)} publisherName={periodicSummary?.publisherName}
              canSign={userRole === 'student'} confirmed={confirmed} signing={signing}
              onConfirm={setConfirmed} onSign={confirmReport} loading={signatureLoading} error={signatureError} />}
          /> : <ContentEmpty description="Không có dữ liệu báo cáo" />}
      </div>
    </Modal>
  </>;
}

export default EvaluationReportModal;
