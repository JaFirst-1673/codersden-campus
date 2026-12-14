/**
 * Legacy notification handlers. Course emails are sent by the educationMail callable.
 */
const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { logger } = require("firebase-functions");
const { sendEmail, buildEmailTemplate, getStudentsFromClass, getStudentInfo, APP_URL } = require("./emailHelpers");


// ═══════════════════════════════════════════════════════════════════════════════
// EXAM TRIGGERS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Trigger: Khi có kỳ thi mới được tạo
 * Collection: exams
 * Action: Gửi email thông báo tới học sinh trong lớp
 */
exports.onExamCreated = onDocumentCreated(
  "exams/{examId}",
  async (event) => {
    const exam = event.data.data();
    const examId = event.params.examId;

    logger.info(`📝 New exam created: ${examId}`);

    try {
      if (!exam.classId) {
        logger.warn("Exam has no classId, skipping notification");
        return;
      }

      const students = await getStudentsFromClass(exam.classId);
      logger.info(`Found ${students.length} students to notify`);

      // Format exam date
      let examDateStr = "Chưa xác định";
      if (exam.examDate || exam.dueDate) {
        const examDate = new Date(exam.examDate || exam.dueDate);
        examDateStr = examDate.toLocaleDateString("vi-VN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      // Get class name
      let className = "Lớp học";
      try {
        const classDoc = await getFirestore().collection("classes").doc(exam.classId).get();
        if (classDoc.exists) {
          className = classDoc.data().className || className;
        }
      } catch (e) {
        logger.warn("Could not fetch class name:", e.message);
      }

      // Format type
      const formatLabel = {
        mc: "Trắc nghiệm",
        essay: "Tự luận",
        code: "Thực hành Code",
        mc_essay: "Trắc nghiệm + Tự luận",
        mc_code: "Trắc nghiệm + Code",
        essay_code: "Tự luận + Code",
        mc_essay_code: "TN + TL + Code",
        file_link: "Nộp Link/File",
        hkico: "Thi HKICO",
      };
      const typeLabel = formatLabel[exam.examFormat] || exam.examFormat || "Bài thi";

      for (const student of students) {
        const emailHtml = buildEmailTemplate({
          icon: "📝",
          title: "Kỳ thi mới được tạo",
          greeting: `Xin chào <strong>${student.displayName || "bạn"}</strong>,`,
          message: `Bạn có một kỳ thi mới từ <strong>${className}</strong>:<br/><br/>
                    <div style="background:#f8fafc;padding:16px;border-radius:12px;margin:12px 0;">
                      <div style="font-size:16px;font-weight:700;color:#1e293b;">🎯 ${exam.title || "Kỳ thi không tiêu đề"}</div>
                      <div style="font-size:13px;color:#64748b;margin-top:8px;">
                        <div>📋 <strong>Loại:</strong> ${typeLabel}</div>
                        <div>📅 <strong>Ngày thi:</strong> ${examDateStr}</div>
                        <div>🏆 <strong>Điểm tối đa:</strong> ${exam.totalPoints || 10} điểm</div>
                        <div>⏱️ <strong>Thời gian:</strong> ${exam.duration ? `${exam.duration} phút` : "Không giới hạn"}</div>
                      </div>
                    </div>
                    Vui lòng đăng nhập hệ thống để ôn tập và làm bài thi.`,
          ctaText: "Xem kỳ thi",
          ctaLink: `${APP_URL}/exams`,
          warningText: examDateStr !== "Chưa xác định" ? `Ngày thi: ${examDateStr}. Hãy chuẩn bị kỹ lưỡng!` : null,
        });

        await sendEmail({
          to: student.personalEmail,
          subject: `📝 Kỳ thi mới: ${exam.title || "Kỳ thi"} - ${className}`,
          html: emailHtml,
        });
      }

      logger.info(`📧 Completed sending ${students.length} exam notifications`);
    } catch (error) {
      logger.error("❌ Error in onExamCreated:", error.message);
    }
  }
);

/**
 * Trigger: Khi kết quả thi được chấm (gradedAt được set)
 * Collection: examResults
 * Action: Gửi email điểm tới học sinh
 */
exports.onExamResultGraded = onDocumentUpdated(
  "examResults/{resultId}",
  async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    const resultId = event.params.resultId;

    // Chỉ gửi khi gradedAt mới được set (chưa từng chấm)
    if (before.gradedAt || !after.gradedAt) {
      logger.info("Exam result not newly graded, skipping");
      return;
    }

    logger.info(`✅ Exam result graded: ${resultId}`);

    try {
      const studentId = after.studentId;
      if (!studentId) {
        logger.warn("Exam result has no studentId, skipping");
        return;
      }

      const student = await getStudentInfo(studentId);
      if (!student || !student.personalEmail) {
        logger.warn(`No personal email for student ${studentId}, skipping`);
        return;
      }

      // Lấy thông tin kỳ thi
      const examId = after.examId;
      let examTitle = "Kỳ thi";
      let className = "Lớp học";
      let maxScore = 10;

      if (examId) {
        try {
          const examDoc = await getFirestore().collection("exams").doc(examId).get();
          if (examDoc.exists) {
            const exam = examDoc.data();
            examTitle = exam.title || examTitle;
            maxScore = exam.totalPoints || maxScore;

            if (exam.classId) {
              const classDoc = await getFirestore().collection("classes").doc(exam.classId).get();
              if (classDoc.exists) {
                className = classDoc.data().className || className;
              }
            }
          }
        } catch (e) {
          logger.warn("Could not fetch exam info:", e.message);
        }
      }

      const score = after.score ?? after.totalScore ?? 0;
      const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;

      let gradeLabel, gradeColor;
      if (percentage >= 85) { gradeLabel = "Xuất sắc"; gradeColor = "#10b981"; }
      else if (percentage >= 70) { gradeLabel = "Tốt"; gradeColor = "#3b82f6"; }
      else if (percentage >= 55) { gradeLabel = "Khá"; gradeColor = "#f59e0b"; }
      else if (percentage >= 40) { gradeLabel = "Trung bình"; gradeColor = "#f97316"; }
      else { gradeLabel = "Cần cải thiện"; gradeColor = "#ef4444"; }

      const emailHtml = buildEmailTemplate({
        icon: "🎯",
        title: "Kết quả kỳ thi",
        greeting: `Xin chào <strong>${student.displayName || "bạn"}</strong>,`,
        message: `Kết quả kỳ thi của bạn:<br/><br/>
                  <div style="background:#f8fafc;padding:20px;border-radius:12px;margin:12px 0;text-align:center;">
                    <div style="font-size:14px;color:#64748b;margin-bottom:8px;">🎯 ${examTitle}</div>
                    <div style="font-size:13px;color:#64748b;margin-bottom:12px;">${className}</div>
                    <div style="font-size:36px;font-weight:800;color:${gradeColor};margin-bottom:8px;">
                      ${score}/${maxScore}
                    </div>
                    <div style="display:inline-block;background:${gradeColor}20;color:${gradeColor};padding:6px 16px;border-radius:20px;font-weight:700;font-size:14px;">
                      ${gradeLabel} (${percentage}%)
                    </div>
                  </div>
                  ${after.teacherComment ? `<div style="background:#fef3c7;padding:14px;border-radius:12px;margin-top:12px;font-size:13px;color:#92400e;">
                    💬 <strong>Nhận xét:</strong> ${after.teacherComment}
                  </div>` : ""}`,
        ctaText: "Xem chi tiết",
        ctaLink: `${APP_URL}/exams`,
      });

      await sendEmail({
        to: student.personalEmail,
        subject: `🎯 Kết quả: ${score}/${maxScore} - ${examTitle}`,
        html: emailHtml,
      });

      logger.info(`✅ Exam grade notification sent to ${student.personalEmail}`);
    } catch (error) {
      logger.error("❌ Error in onExamResultGraded:", error.message);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// CERTIFICATE TRIGGER
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Trigger: Khi có chứng chỉ mới được cấp
 * Collection: certificates
 * Action: Gửi email kèm link xem chứng chỉ
 */
exports.onCertificateCreated = onDocumentCreated(
  "certificates/{certId}",
  async (event) => {
    const cert = event.data.data();
    const certId = event.params.certId;

    logger.info(`🏆 New certificate created: ${certId}`);

    try {
      const studentId = cert.studentId;
      if (!studentId) {
        logger.warn("Certificate has no studentId, skipping");
        return;
      }

      const student = await getStudentInfo(studentId);
      if (!student || !student.personalEmail) {
        logger.warn(`No personal email for student ${studentId}, skipping`);
        return;
      }

      // Xác định loại chứng chỉ
      const certType = cert.type === "pcap_module" ? "PCAP Module" : "Hoàn thành Học phần";
      const courseName = cert.courseName || cert.moduleName || "Khóa học";
      const certCode = cert.certCode || certId;

      // Format date
      const completedDate = cert.completedAt
        ? new Date(cert.completedAt.toDate ? cert.completedAt.toDate() : cert.completedAt)
        : new Date();
      const dateStr = completedDate.toLocaleDateString("vi-VN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      });

      const verifyLink = `${APP_URL}/p/cert/${certCode}`;

      const emailHtml = buildEmailTemplate({
        icon: "🏆",
        title: "Chúc mừng bạn!",
        greeting: `Xin chào <strong>${student.displayName || "bạn"}</strong>,</br></br>
                   Chúng tôi vui mừng thông báo rằng bạn đã hoàn thành <strong>${certType}</strong>!`,
        message: `<div style="background:linear-gradient(135deg,#f0fdf4,#ecfdf5);padding:24px;border-radius:16px;margin:16px 0;border:2px solid #bbf7d0;">
                    <div style="text-align:center;margin-bottom:16px;">
                      <span style="font-size:48px;">🏆</span>
                    </div>
                    <div style="font-size:18px;font-weight:800;color:#166534;text-align:center;margin-bottom:12px;">
                      CHỨNG CHỈ HOÀN THÀNH
                    </div>
                    <div style="font-size:15px;color:#15803d;text-align:center;margin-bottom:16px;">
                      <strong>${courseName}</strong>
                    </div>
                    <div style="font-size:13px;color:#166534;text-align:center;">
                      Ngày hoàn thành: ${dateStr}<br/>
                      Mã chứng chỉ: <code style="background:#dcfce7;padding:2px 8px;border-radius:4px;">${certCode}</code>
                    </div>
                  </div>
                  Chứng chỉ này là minh chứng cho sự nỗ lực và thành tích học tập của bạn tại Coder's Den.`,
        ctaText: "Xem & Tải chứng chỉ",
        ctaLink: verifyLink,
        warningText: `Mã xác minh: ${certCode}. Bạn có thể dùng mã này để xác thực chứng chỉ tại ${verifyLink}`,
      });

      await sendEmail({
        to: student.personalEmail,
        subject: `🏆 Chúc mừng! Chứng chỉ ${certType} - ${courseName}`,
        html: emailHtml,
      });

      logger.info(`✅ Certificate notification sent to ${student.personalEmail}`);
    } catch (error) {
      logger.error("❌ Error in onCertificateCreated:", error.message);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// REPORT TRIGGER
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Trigger: Khi có báo cáo học tập định kỳ mới được tạo
 * Collection: student_public_reports
 * Action: Gửi email kèm link xem báo cáo
 */
exports.onReportCreated = onDocumentCreated(
  "student_public_reports/{reportId}",
  async (event) => {
    const report = event.data.data();
    const reportId = event.params.reportId;

    logger.info(`📊 New report created: ${reportId}`);

    try {
      const studentId = report.studentId;
      if (!studentId) {
        logger.warn("Report has no studentId, skipping");
        return;
      }

      const student = await getStudentInfo(studentId);
      if (!student || !student.personalEmail) {
        logger.warn(`No personal email for student ${studentId}, skipping`);
        return;
      }

      // Lấy thông tin báo cáo
      const sessionLabel = { 4: "Giữa kỳ I", 9: "Giữa kỳ II", 12: "Cuối kỳ" };
      const buoi = report.sessionBuoi || 0;
      const sessionName = sessionLabel[buoi] || `Buổi ${buoi}`;
      const className = report.className || "Lớp học";
      const hocPhan = report.hocPhan ? `Học phần ${report.hocPhan}` : "";

      // Điểm GPA
      const gpa = report.gpa10 || report.gpa || 0;
      let gradeLabel, gradeColor;
      if (gpa >= 8.5) { gradeLabel = "A - Xuất sắc"; gradeColor = "#10b981"; }
      else if (gpa >= 7.0) { gradeLabel = "B - Tốt"; gradeColor = "#3b82f6"; }
      else if (gpa >= 5.5) { gradeLabel = "C - Khá"; gradeColor = "#f59e0b"; }
      else if (gpa >= 4.0) { gradeLabel = "D - Trung bình"; gradeColor = "#f97316"; }
      else { gradeLabel = "F - Yếu"; gradeColor = "#ef4444"; }

      const reportLink = `${APP_URL}/p/${reportId}`;

      const emailHtml = buildEmailTemplate({
        icon: "📊",
        title: "Báo cáo học tập định kỳ",
        greeting: `Xin chào <strong>${student.displayName || "bạn"}</strong>,</br></br>
                   Báo cáo học tập định kỳ của bạn đã được tạo.`,
        message: `<div style="background:#f8fafc;padding:20px;border-radius:12px;margin:12px 0;">
                    <div style="text-align:center;margin-bottom:16px;">
                      <div style="font-size:13px;color:#64748b;">${className} - ${sessionName}</div>
                      <div style="font-size:13px;color:#64748b;">${hocPhan}</div>
                    </div>
                    <div style="text-align:center;">
                      <div style="font-size:36px;font-weight:800;color:${gradeColor};">
                        GPA: ${typeof gpa === 'number' ? gpa.toFixed(1) : gpa}/10
                      </div>
                      <div style="display:inline-block;background:${gradeColor}20;color:${gradeColor};padding:6px 16px;border-radius:20px;font-weight:700;font-size:14px;margin-top:8px;">
                        ${gradeLabel}
                      </div>
                    </div>
                  </div>
                  Báo cáo bao gồm điểm chuyên cần, bài tập, kỳ thi và nhận xét của giáo viên.`,
        ctaText: "Xem báo cáo chi tiết",
        ctaLink: reportLink,
        warningText: "Điểm số trong báo cáo được tính theo trọng số quy định của từng mốc báo cáo.",
      });

      await sendEmail({
        to: student.personalEmail,
        subject: `📊 Báo cáo ${sessionName} - ${className} - GPA: ${typeof gpa === 'number' ? gpa.toFixed(1) : gpa}/10`,
        html: emailHtml,
      });

      logger.info(`✅ Report notification sent to ${student.personalEmail}`);
    } catch (error) {
      logger.error("❌ Error in onReportCreated:", error.message);
    }
  }
);

module.exports = {};
