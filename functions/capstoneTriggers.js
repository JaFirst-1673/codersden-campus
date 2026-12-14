/**
 * capstoneTriggers.js
 * Firestore triggers for Capstone Project notifications
 */

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { onDocumentCreated, onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { onRequest } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions");
const { sendEmail, buildEmailTemplate, getStudentsFromCapstoneProject, getStudentInfo, APP_URL } = require("./emailHelpers");

initializeApp();

// ═══════════════════════════════════════════════════════════════════════════════
// CAPSTONE PROJECT TRIGGERS
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Trigger: Khi co dong an moi duoc giao cho hoc sinh
 * Collection: capstone_projects
 */
exports.onCapstoneProjectCreated = onDocumentCreated(
  "capstone_projects/{projectId}",
  async (event) => {
    const project = event.data.data();
    const projectId = event.params.projectId;

    logger.info("New capstone project created: " + projectId);

    try {
      const students = await getStudentsFromCapstoneProject(project);

      if (students.length === 0) {
        logger.warn("No students found for capstone project, skipping");
        return;
      }

      logger.info("Found " + students.length + " students to notify");

      // Format deadline
      let deadlineStr = "Chua dat deadline";
      if (project.deadline) {
        const deadline = new Date(project.deadline);
        deadlineStr = deadline.toLocaleDateString("vi-VN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      // Project type label
      const typeLabel = {
        INDIVIDUAL: "Ca nhan",
        GROUP: "Nhom (2-3 HS)",
        CLASS: "Du an Lop",
      };
      const projectType = typeLabel[project.projectType] || project.projectType || "Ca nhan";

      // Topic/title
      const projectTitle = project.title || project.assignedTopicsList || "Do an cuoi khoa";

      for (const student of students) {
        const emailHtml = buildEmailTemplate({
          icon: "*",
          title: "Do an moi duoc giao",
          greeting: "Xin chao <strong>" + (student.displayName || "ban") + "</strong>,<br/><br/>Ban co mot do an moi duoc giao trong chuong trinh hoc tai Coder's Den!",
          message: "<div style=\"background:#f8fafc;padding:20px;border-radius:12px;margin:12px 0;\">" +
            "<div style=\"font-size:18px;font-weight:700;color:#1e293b;margin-bottom:12px;\">" + projectTitle + "</div>" +
            "<div style=\"font-size:13px;color:#64748b;line-height:1.8;\">" +
            "<div><strong>Loai du an:</strong> " + projectType + "</div>" +
            "<div><strong>Deadline:</strong> " + deadlineStr + "</div>" +
            "<div><strong>Diem toi da:</strong> " + (project.maxScore || 100) + " diem</div>" +
            "</div></div>",
          ctaText: "Xem chi tiet do an",
          ctaLink: APP_URL + "/projects",
          warningText: deadlineStr !== "Chua dat deadline" ? "Han nop: " + deadlineStr + ". Hay len ke hoach va bao cao tien do dung han!" : "Hay chu y deadline duoc thong bao sau!",
        });

        await sendEmail({
          to: student.personalEmail,
          subject: "Do an moi: " + projectTitle,
          html: emailHtml,
        });
      }

      logger.info("Completed sending " + students.length + " capstone project notifications");
    } catch (error) {
      logger.error("Error in onCapstoneProjectCreated: " + error.message);
    }
  }
);

/**
 * Trigger: Khi hoc sinh nop bao cao tuan
 * Collection: weekly_progress_reports
 */
exports.onWeeklyProgressSubmitted = onDocumentCreated(
  "weekly_progress_reports/{reportId}",
  async (event) => {
    const report = event.data.data();
    const reportId = event.params.reportId;

    logger.info("Weekly progress report submitted: " + reportId);

    try {
      const studentId = report.ownerId || report.studentId;
      if (!studentId) {
        logger.warn("Weekly report has no ownerId/studentId, skipping");
        return;
      }

      const student = await getStudentInfo(studentId);
      if (!student || !student.personalEmail) {
        logger.warn("No personal email for student " + studentId + ", skipping");
        return;
      }

      const projectId = report.projectId;
      let projectTitle = "Do an";
      let className = "Lop hoc";

      if (projectId) {
        try {
          const projectDoc = await getFirestore().collection("capstone_projects").doc(projectId).get();
          if (projectDoc.exists) {
            const proj = projectDoc.data();
            projectTitle = proj.title || proj.assignedTopicsList || projectTitle;
            className = proj.className || className;
          }
        } catch (e) {
          logger.warn("Could not fetch project info: " + e.message);
        }
      }

      const weekNumber = report.weekNumber || 1;
      const completionPercent = report.completionPercent || 0;
      const ragStatus = report.ragStatus || "green";

      const statusLabel = { green: "Tot", yellow: "Can theo doi", red: "Can ho tro" };
      const statusColor = { green: "#10b981", yellow: "#f59e0b", red: "#ef4444" };

      const emailHtml = buildEmailTemplate({
        icon: "OK",
        title: "Da nhan bao cao tuan",
        greeting: "Xin chao <strong>" + (student.displayName || "ban") + "</strong>,<br/><br/>Chung toi da nhan duoc bao cao tien do tuan " + weekNumber + " cua ban.",
        message: "<div style=\"background:#f8fafc;padding:20px;border-radius:12px;margin:12px 0;text-align:center;\">" +
          "<div style=\"font-size:14px;color:#64748b;margin-bottom:8px;\">" + projectTitle + "</div>" +
          "<div style=\"font-size:14px;color:#64748b;margin-bottom:16px;\">" + className + "</div>" +
          "<div style=\"font-size:14px;font-weight:700;color:" + (statusColor[ragStatus] || "#10b981") + ";margin-bottom:12px;\">" +
          "Tuan " + weekNumber + " - " + (statusLabel[ragStatus] || "Tot") + "</div>" +
          "<div style=\"font-size:24px;font-weight:800;color:#1e293b;\">" + completionPercent + "%</div>" +
          "<div style=\"font-size:12px;color:#64748b;\">Tien do hoan thanh</div></div>" +
          "Giao vien se xem xet va phan hoi trong thoi gian som nhat.",
        ctaText: "Xem chi tiet",
        ctaLink: APP_URL + "/projects",
      });

      await sendEmail({
        to: student.personalEmail,
        subject: "Da nhan bao cao tuan " + weekNumber + " - " + projectTitle,
        html: emailHtml,
      });

      logger.info("Weekly report confirmation sent to " + student.personalEmail);
    } catch (error) {
      logger.error("Error in onWeeklyProgressSubmitted: " + error.message);
    }
  }
);

/**
 * Trigger: Khi hoc sinh nop dong an/bai lam cuoi khoa
 * Collection: capstone_submissions
 */
exports.onCapstoneSubmitted = onDocumentCreated(
  "capstone_submissions/{submissionId}",
  async (event) => {
    const submission = event.data.data();
    const submissionId = event.params.submissionId;

    logger.info("Capstone submission submitted: " + submissionId);

    try {
      const studentId = submission.studentId || submission.leaderId || submission.userId;
      if (!studentId) {
        logger.warn("Capstone submission has no student ID, skipping");
        return;
      }

      const student = await getStudentInfo(studentId);
      if (!student || !student.personalEmail) {
        logger.warn("No personal email for student " + studentId + ", skipping");
        return;
      }

      const projectId = submission.projectId;
      let projectTitle = "Do an cuoi khoa";
      let className = "Lop hoc";

      if (projectId) {
        try {
          const projectDoc = await getFirestore().collection("capstone_projects").doc(projectId).get();
          if (projectDoc.exists) {
            const proj = projectDoc.data();
            projectTitle = proj.title || proj.assignedTopicsList || projectTitle;
            className = proj.className || className;
          }
        } catch (e) {
          logger.warn("Could not fetch project info: " + e.message);
        }
      }

      const submittedAt = submission.submittedAt
        ? new Date(submission.submittedAt).toLocaleString("vi-VN")
        : new Date().toLocaleString("vi-VN");

      const emailHtml = buildEmailTemplate({
        icon: "OK",
        title: "Da nhan bai nop dong an",
        greeting: "Xin chao <strong>" + (student.displayName || "ban") + "</strong>,<br/><br/>Chung toi da nhan duoc bai nop dong an cua ban!",
        message: "<div style=\"background:#f0fdf4;padding:24px;border-radius:12px;margin:12px 0;border:2px solid #bbf7d0;\">" +
          "<div style=\"text-align:center;margin-bottom:16px;\">" +
          "<div style=\"font-size:16px;font-weight:700;color:#166534;margin-bottom:8px;\">BAI NOP DA DUOC GHI NHAN</div>" +
          "<div style=\"font-size:14px;color:#15803d;\">" + projectTitle + "</div>" +
          "<div style=\"font-size:13px;color:#15803d;\">" + className + "</div></div>" +
          "<div style=\"font-size:13px;color:#166534;text-align:center;\">Thoi gian nop: " + submittedAt + "</div></div>" +
          "<div style=\"background:#fef3c7;padding:12px;border-radius:8px;font-size:13px;color:#92400e;margin-top:12px;\">" +
          "Giao vien se cham diem va gui ket qua cho ban trong thoi gian som nhat.</div>",
        ctaText: "Theo doi ket qua",
        ctaLink: APP_URL + "/projects",
      });

      await sendEmail({
        to: student.personalEmail,
        subject: "Da nhan bai nop: " + projectTitle,
        html: emailHtml,
      });

      logger.info("Capstone submission confirmation sent to " + student.personalEmail);
    } catch (error) {
      logger.error("Error in onCapstoneSubmitted: " + error.message);
    }
  }
);

/**
 * Trigger: Khi dong an duoc cham diem (teacherScoreTotal duoc set)
 * Collection: capstone_submissions
 */
exports.onCapstoneGraded = onDocumentUpdated(
  "capstone_submissions/{submissionId}",
  async (event) => {
    const before = event.data.before.data();
    const after = event.data.after.data();
    const submissionId = event.params.submissionId;

    const beforeScore = before.teacherScoreTotal || before.score;
    const afterScore = after.teacherScoreTotal || after.score;

    if (beforeScore !== undefined && beforeScore !== null) {
      logger.info("Capstone already graded, skipping duplicate notification");
      return;
    }

    if (afterScore === undefined || afterScore === null) {
      logger.info("Capstone has no score yet, skipping");
      return;
    }

    logger.info("Capstone project graded: " + submissionId);

    try {
      const studentId = after.studentId || after.leaderId;
      if (!studentId) {
        logger.warn("Capstone submission has no student ID, skipping");
        return;
      }

      const student = await getStudentInfo(studentId);
      if (!student || !student.personalEmail) {
        logger.warn("No personal email for student " + studentId + ", skipping");
        return;
      }

      const projectId = after.projectId;
      let projectTitle = "Do an cuoi khoa";
      let className = "Lop hoc";
      let maxScore = 100;

      if (projectId) {
        try {
          const projectDoc = await getFirestore().collection("capstone_projects").doc(projectId).get();
          if (projectDoc.exists) {
            const proj = projectDoc.data();
            projectTitle = proj.title || proj.assignedTopicsList || projectTitle;
            className = proj.className || className;
            maxScore = proj.maxScore || maxScore;
          }
        } catch (e) {
          logger.warn("Could not fetch project info: " + e.message);
        }
      }

      const percentage = maxScore > 0 ? Math.round((afterScore / maxScore) * 100) : 0;

      let gradeLabel, gradeColor;
      if (percentage >= 90) { gradeLabel = "Xuat sac"; gradeColor = "#10b981"; }
      else if (percentage >= 80) { gradeLabel = "Tot"; gradeColor = "#3b82f6"; }
      else if (percentage >= 70) { gradeLabel = "Kha"; gradeColor = "#8b5cf6"; }
      else if (percentage >= 60) { gradeLabel = "Trung binh"; gradeColor = "#f59e0b"; }
      else { gradeLabel = "Can cai thien"; gradeColor = "#ef4444"; }

      const emailHtml = buildEmailTemplate({
        icon: "OK",
        title: "Ket qua dong an cuoi khoa",
        greeting: "Xin chao <strong>" + (student.displayName || "ban") + "</strong>,<br/><br/>Ket qua dong an cuoi khoa cua ban da duoc cong bo!",
        message: "<div style=\"background:linear-gradient(135deg,#f0fdf4,#ecfdf5);padding:28px;border-radius:16px;margin:12px 0;border:2px solid #bbf7d0;text-align:center;\">" +
          "<div style=\"font-size:14px;color:#64748b;margin-bottom:8px;\">" + projectTitle + "</div>" +
          "<div style=\"font-size:13px;color:#64748b;margin-bottom:16px;\">" + className + "</div>" +
          "<div style=\"font-size:48px;font-weight:800;color:" + gradeColor + ";margin-bottom:8px;\">" + afterScore + "/" + maxScore + "</div>" +
          "<div style=\"display:inline-block;background:" + gradeColor + "20;color:" + gradeColor + ";padding:8px 20px;border-radius:20px;font-weight:700;font-size:16px;\">" + gradeLabel + " (" + percentage + "%)</div></div>" +
          (after.teacherComment ? "<div style=\"background:#fef3c7;padding:14px;border-radius:12px;margin-top:12px;font-size:13px;color:#92400e;\">Nhan xet cua giao vien:<br/>" + after.teacherComment + "</div>" : ""),
        ctaText: "Xem chi tiet",
        ctaLink: APP_URL + "/projects",
      });

      await sendEmail({
        to: student.personalEmail,
        subject: "Ket qua: " + afterScore + "/" + maxScore + " - " + projectTitle,
        html: emailHtml,
      });

      logger.info("Capstone grade notification sent to " + student.personalEmail);
    } catch (error) {
      logger.error("Error in onCapstoneGraded: " + error.message);
    }
  }
);

// ═══════════════════════════════════════════════════════════════════════════════
// CLOUD SCHEDULER: Deadline Overdue Warning
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Cloud Scheduler HTTP Endpoint: Chay hang ngay de kiem tra deadline tre han
 * Can be triggered by Cloud Scheduler via HTTP POST
 */
exports.checkOverdueDeadlines = onRequest(async (req, res) => {
    logger.info("Checking for overdue capstone deadlines...");

    try {
      const now = new Date();

      const projectsSnap = await getFirestore()
        .collection("capstone_projects")
        .where("status", "==", "active")
        .get();

      logger.info("Found " + projectsSnap.size + " active capstone projects");

      for (const projectDoc of projectsSnap.docs) {
        const project = projectDoc.data();
        const projectId = projectDoc.id;

        if (!project.deadline) continue;

        const deadline = new Date(project.deadline);
        const isOverdue = deadline < now;

        if (!isOverdue) continue;

        logger.info("Project " + projectId + " is overdue, checking submissions...");

        const submissionsSnap = await getFirestore()
          .collection("capstone_submissions")
          .where("projectId", "==", projectId)
          .get();

        if (!submissionsSnap.empty) {
          logger.info("Project " + projectId + " has submissions, skipping overdue warning");
          continue;
        }

        const students = await getStudentsFromCapstoneProject(project);

        for (const student of students) {
          if (!student.personalEmail) continue;

          const projectTitle = project.title || project.assignedTopicsList || "Do an cuoi khoa";
          const overdueDays = Math.floor((now - deadline) / (1000 * 60 * 60 * 24));

          const emailHtml = buildEmailTemplate({
            icon: "!",
            title: "Canh bao: Deadline da qua!",
            greeting: "Xin chao <strong>" + (student.displayName || "ban") + "</strong>,<br/><br/><span style=\"color:#dc2626;\"><strong>QUAN TRONG:</strong> Deadline da qua nhung ban chua nop dong an!</span>",
            message: "<div style=\"background:#fee2e2;padding:20px;border-radius:12px;margin:12px 0;border:2px solid #fca5a5;\">" +
              "<div style=\"font-size:14px;color:#dc2626;font-weight:700;margin-bottom:12px;\">" + projectTitle + "</div>" +
              "<div style=\"font-size:13px;color:#991b1b;\">Deadline: " + deadline.toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + "</div>" +
              "<div style=\"font-size:13px;color:#991b1b;\">Da tre: <strong>" + overdueDays + " ngay</strong></div></div>" +
              "<div style=\"background:#fef3c7;padding:14px;border-radius:12px;margin-top:12px;font-size:13px;color:#92400e;\">Hay nop ngay de tranh biem diem kem. Neu co ly do chinh dang, hay lien he giao vien.</div>",
            ctaText: "Nop bai ngay",
            ctaLink: APP_URL + "/projects",
          });

          await sendEmail({
            to: student.personalEmail,
            subject: "CANH BAO: Da tre " + overdueDays + " ngay - " + projectTitle,
            html: emailHtml,
          });

          logger.info("Overdue warning sent to " + student.personalEmail);
        }
      }

      logger.info("Overdue deadline check completed");
      res.status(200).send("OK");
    } catch (error) {
      logger.error("Error in checkOverdueDeadlines: " + error.message);
      res.status(500).send("Error: " + error.message);
    }
  }
);

module.exports = {};
