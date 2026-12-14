import { mark } from '../utils/reportPresentation';
import { ProjectCriteria } from '../components/ReportCriteria';
import StudentReportLayout from '../components/StudentReportLayout';
import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Button, Table, Tag } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import moment from 'moment';
import PageState from '../components/common/PageState';
import PublishedRichText from '../components/PublishedRichText';
import {
    studentScoreComponents, TekyReportFeedback, TekyReportHeader, TekyReportLayout,
    TekyReportSection, TekyReportTrend,
} from '../components/TekyReport';
import { ClassReportAnalysis, reportAttendance, StudentReportAnalysis } from '../components/TekyReportAnalysis';

const formatDate = (value, pattern = 'DD/MM/YYYY') => value && moment(value).isValid() ? moment(value).format(pattern) : '—';

const gradeColumns = [
    { title: 'Tên bài', dataIndex: 'title', render: title => <strong>{title}</strong> },
    { title: 'Loại', dataIndex: 'type', width: 106 },
    { title: 'Hạn nộp', dataIndex: 'dueDate', width: 114, render: date => formatDate(date) },
    { title: 'Điểm', dataIndex: 'score', width: 76, align: 'center', render: mark },
];

const dailyColumns = [
    { title: 'Buổi', dataIndex: 'buoi', width: 64 },
    { title: 'Ngày', dataIndex: 'date', width: 82, render: date => formatDate(date, 'DD/MM') },
    { title: 'Điểm danh', dataIndex: 'attendance', width: 122, render: status => {
        const { type, name } = reportAttendance(status);
        return <Tag color={type}>{name}</Tag>;
    } },
    { title: 'Điểm', dataIndex: 'score', width: 64, align: 'center', render: mark },
    { title: 'Nhận xét', dataIndex: 'evaluation', render: text => <PublishedRichText value={text || '—'} /> },
];

function PublicCapstone({ capstone }) {
    const { submission, project, personalScore } = capstone;
    const demo = submission?.demoLink || submission?.linkDemo || submission?.fileLinkAnswer;
    const source = submission?.sourceCode || submission?.linkSource || submission?.githubLink;

    return <TekyReportSection id="report-project" title="Đồ án cuối học phần">
        <div className="teky-report-capstone">
            {submission?.groupScore != null && <span>Điểm nhóm <b>{mark(submission.groupScore)}</b></span>}
            <strong>{project?.title || submission?.projectName || 'Đồ án cuối học phần'}</strong>
            <span>{personalScore != null ? 'Điểm cá nhân' : 'Điểm đồ án'} <b>{mark(personalScore ?? submission?.teacherScoreTotal)}</b></span>
            {(demo || source) && <div className="teky-report-capstone-links">
                {demo && <Button href={demo} target="_blank" rel="noopener noreferrer">Xem demo</Button>}
                {source && <Button href={source} target="_blank" rel="noopener noreferrer">Mã nguồn</Button>}
            </div>}
        </div>
        <ProjectCriteria project={project} submission={submission}/>
        {submission?.teacherFeedback && <div className="teky-report-capstone-note"><PublishedRichText value={submission.teacherFeedback} /></div>}
    </TekyReportSection>;
}

function ClassResults({ students, hasExam2, isFinal }) {
    const columns = [
        { title: 'Học viên', dataIndex: 'name', render: name => <strong>{name}</strong> },
        { title: 'Chuyên cần', dataIndex: 'attendanceRate', align: 'center', render: value => value == null ? '—' : `${mark(value)}%` },
        ...(students.some(student => student.hasAsm) ? [{ title: 'Bài tập (TB)', dataIndex: 'avgAsm', align: 'center', render: mark }] : []),
        { title: hasExam2 ? 'Thi lần 1' : 'Bài thi', dataIndex: 'exam1', align: 'center', render: mark },
        ...(hasExam2 ? [{ title: 'Thi lần 2', dataIndex: 'exam2', align: 'center', render: mark }] : []),
        ...(isFinal ? [{ title: 'Đồ án', dataIndex: 'capstoneScore', align: 'center', render: mark }] : []),
        { title: 'Tổng kết', dataIndex: 'gpa', align: 'center', render: mark },
    ];
    return <TekyReportSection id="report-class-results" title="Kết quả của lớp">
        <Table dataSource={students} columns={columns} pagination={false} size="small"
            scroll={{ x: 'max-content' }} rowKey={(student, index) => `${student.name}-${index}`} />
    </TekyReportSection>;
}

export default function PublicReportPage() {
    const { shareId } = useParams();
    const [loading, setLoading] = useState(true);
    const [data, setData] = useState(null);
    const [accessError, setAccessError] = useState(false);

    useEffect(() => {
        const previousTitle = document.title;
        document.title = 'Báo cáo học phần | TEKY Academy';
        return () => { document.title = previousTitle; };
    }, []);

    useEffect(() => {
        let active = true;
        setLoading(true);
        setAccessError(false);
        setData(null);
        httpsCallable(getFunctions(), 'readSharedReport')({ code: shareId })
            .then(response => { if (active) setData(response.data); })
            .catch(() => { if (active) setAccessError(true); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [shareId]);

    useEffect(() => {
        if (loading || !data) return;
        const sectionId = window.location.hash.slice(1);
        if (sectionId.startsWith('report-')) document.getElementById(sectionId)?.scrollIntoView();
    }, [loading, data]);

    const isStudent = data?.type === 'student_report';
    const { classInfo, studentInfo, reportData, overviewText, studentsStats = [], totalStudents,
        createdAt, dailyRecords = [], capstoneData, stats, finalSummary, attachedGrades = [] } = data || {};
    const period = classInfo?.hocPhan != null ? `Học phần ${classInfo.hocPhan}` : '';
    const scoreComponents = studentScoreComponents(finalSummary);
    const stage = studentsStats[0]?.stage;
    const hasExam2 = stage != null ? Number(stage) >= 2 : Number(classInfo?.buoi) >= 9;
    const isFinal = stage != null ? Number(stage) === 3 : Number(classInfo?.buoi) >= 12;
    const links = [
        ['report-feedback', 'Nhận xét'],
        ['report-class-results', 'Kết quả của lớp'],
        studentsStats.length > 0 && ['report-analysis', 'Phân tích'],
    ].filter(Boolean);

    return <main className="teky-report teky-report-public">
        <TekyReportHeader>
            {classInfo && <Button type="primary" icon={<PrinterOutlined />} onClick={() => window.print()}>In báo cáo</Button>}
        </TekyReportHeader>
        {loading || !classInfo ? <div className="teky-report-status">
            {loading ? <PageState title="Đang mở báo cáo học phần" busy /> : accessError
                ? <PageState title="Chưa tải được báo cáo" description="Kiểm tra kết nối hoặc liên hệ người gửi." error
                    actions={<Button onClick={() => window.location.reload()}>Thử lại</Button>} />
                : <PageState title="Liên kết báo cáo không còn hiệu lực" description="Báo cáo có thể đã được thay thế hoặc thu hồi. Vui lòng liên hệ giáo viên để nhận liên kết mới nhất." />}
        </div> : isStudent ? <StudentReportLayout
            name={studentInfo?.name || 'Học viên'} classroom={classInfo.className} subject={classInfo.subjectName}
            moduleNumber={classInfo.hocPhan} grades={attachedGrades} records={dailyRecords} summary={finalSummary}
            attendance={classInfo.attendanceRequired !== false}
            byline={[classInfo.teacherName, createdAt && formatDate(createdAt)].filter(Boolean).join(' · ')}
            feedback={reportData?.reviewContent && <PublishedRichText value={reportData.reviewContent} />}
            work={(attachedGrades.length > 0 || Boolean(capstoneData)) && <>
                {attachedGrades.length > 0 && <TekyReportSection id="report-grades" title="Bài tập và bài thi" className="teky-report-assignments">
                    <Table dataSource={attachedGrades} columns={gradeColumns} pagination={false}
                        size="small" scroll={{ x: 510 }} rowKey={(grade, index) => `${grade.title}-${index}`} />
                </TekyReportSection>}
                {capstoneData && <PublicCapstone capstone={capstoneData} />}
            </>}
            history={Boolean(dailyRecords.length || scoreComponents.length || reportData?.kienThucDaHoc || reportData?.kienThucSapHoc) && <>
                {(reportData?.kienThucDaHoc || reportData?.kienThucSapHoc) && <TekyReportSection id="report-learning" title="Nội dung học">
                    {reportData.kienThucDaHoc && <TekyReportFeedback title="Kiến thức đã học" value={reportData.kienThucDaHoc} />}
                    {reportData.kienThucSapHoc && <TekyReportFeedback title="Nội dung sắp học" value={reportData.kienThucSapHoc} />}
                </TekyReportSection>}
                <TekyReportTrend id="report-trend" records={dailyRecords} />
                {dailyRecords.length > 0 && <TekyReportSection id="report-history" title="Lịch sử học tập">
                    <Table dataSource={dailyRecords} columns={dailyColumns} pagination={false}
                        size="small" scroll={{ x: 600 }} rowKey="buoi" />
                </TekyReportSection>}
                <StudentReportAnalysis components={scoreComponents} records={dailyRecords} attendanceRate={stats?.attendanceRate} />
            </>}
        /> : <TekyReportLayout
            intro={{
                title: 'Báo cáo tổng kết lớp', name: classInfo.subjectName || classInfo.className,
                details: [['Lớp học', classInfo.className], ['Kỳ báo cáo', period],
                    ['Giáo viên bộ môn', classInfo.teacherName], ['Ngày xuất bản', createdAt && formatDate(createdAt)]],
                highlight: { label: 'Sĩ số', value: totalStudents ?? studentsStats.length, unit: 'học viên' },
            }}
            links={links}
            lead={<TekyReportFeedback id="report-feedback" title="Đánh giá và định hướng chung" value={overviewText}
                empty="Chưa có nhận xét chung cho lớp." />}>
            <ClassResults students={studentsStats} hasExam2={hasExam2} isFinal={isFinal} />
            <ClassReportAnalysis students={studentsStats} hasExam2={hasExam2} isFinal={isFinal} />
        </TekyReportLayout>}
    </main>;
}
