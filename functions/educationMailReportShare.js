const { createHash } = require('node:crypto');
const { FieldValue } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');

const { reportVersion } = require('./reportSignature');

const shareKey = (lessonId, studentId) => createHash('sha256')
  .update(JSON.stringify([lessonId, studentId])).digest('hex');

async function writeReportShare(db, lessonId, student, resource, details) {
  const shares = db.collection('student_public_reports');
  const index = db.collection('educationMailReportShares').doc(shareKey(lessonId, student.id));
  return db.runTransaction(async transaction => {
    const lesson = (await transaction.get(db.collection('lessons').doc(lessonId))).data();
    const published = lesson?.periodicStudentReports?.[student.id];
    if (published?.isPublished !== true || lesson.classId !== resource.classId ||
        reportVersion(published) !== reportVersion(resource.periodicStudentReports?.[student.id])) {
      throw new HttpsError('failed-precondition', 'Báo cáo đã thay đổi hoặc ngừng công bố. Hãy tải lại trước khi gửi.');
    }
    const record = (await transaction.get(index)).data();
    const version = reportVersion(published);
    const reuse = record?.shareId && record.version === version;
    const share = reuse ? shares.doc(record.shareId) : shares.doc();
    const data = {
      type: 'student_report',
      published: true,
      ...(published.publicationVersion && { publicationVersion: published.publicationVersion }),
      lessonId,
      studentId: student.id,
      classId: lesson.classId,
      classInfo: {
        attendanceRequired: student.reportAttendanceRequired !== false,
        className: details.className,
        subjectName: details.subjectName || '',
        hocPhan: lesson.hocPhan ?? null,
        buoi: lesson.buoi ?? null,
      },
      studentInfo: { name: student.name },
      dailyRecords: student.reportDailyRecords || [],
      attachedGrades: student.reportGrades || [],
      reportData: {
        reviewContent: published.reviewContent || '',
        kienThucDaHoc: published.kienThucDaHoc || '',
        kienThucSapHoc: published.kienThucSapHoc || '',
      },
      createdAt: new Date().toISOString(),
    };
    const attendance = student.reportAttendance;
    if (attendance?.total) data.stats = {
      attendanceRate: Math.round(100 * attendance.present / attendance.total),
      totalCount: attendance.total,
      absentCount: attendance.absent + attendance.excused,
    };
    if (published.finalSummary?.weights) data.finalSummary = published.finalSummary;
    transaction.set(share, data);
    if (!reuse) transaction.set(index, { shareId: share.id, version, createdAt: FieldValue.serverTimestamp() });
    return share.id;
  });
}

async function findReportShare(db, lessonId, studentId, report) {
  const record = await db.collection('educationMailReportShares').doc(shareKey(lessonId, studentId)).get();
  return record.data()?.version === reportVersion(report) ? record.data().shareId : undefined;
}

module.exports = { findReportShare, writeReportShare };
