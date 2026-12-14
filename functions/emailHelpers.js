/**
 * emailHelpers.js
 * Shared email utilities for Cloud Functions
 * Reusable email templates and send function using Gmail SMTP
 */

const { getFirestore } = require('firebase-admin/firestore');
const nodemailer = require("nodemailer");

// Import secrets from centralized secrets.js
const { gmailUser, gmailAppPassword, APP_URL } = require("./secrets.js");

/**
 * Create transporter with Gmail SMTP
 * @returns {nodemailer.Transporter}
 */
function createTransporter(timeoutMs) {
  return nodemailer.createTransport({
    service: "gmail",
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
    auth: {
      user: gmailUser.value().trim(),
      pass: gmailAppPassword.value().replace(/\s/g, ""),
    },
  });
}

/**
 * Base email template - consistent layout across all emails
 * Header gradient + logo + content + CTA button + footer
 *
 * @param {Object} options
 * @param {string} options.icon - Emoji icon for the email (e.g., "📚", "✅")
 * @param {string} options.title - Email title (e.g., "Bài tập mới được giao")
 * @param {string} options.greeting - Personalized greeting (e.g., "Xin chào John")
 * @param {string} options.message - Main message body
 * @param {string} options.ctaText - Button text (e.g., "Xem ngay")
 * @param {string} options.ctaLink - Button link URL
 * @param {string} options.warningText - Optional warning/notice text
 * @returns {string} HTML email content
 */
function buildEmailTemplate({ icon, title, greeting, message, ctaText, ctaLink, warningText }) {
  const warningSection = warningText ? `
          <tr>
            <td style="padding: 20px 36px 0;">
              <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 14px; padding: 14px 18px;">
                <div style="font-size: 12.5px; color: #92400e; line-height: 1.6;">
                  💡 <strong>Lưu ý:</strong> ${warningText}
                </div>
              </div>
            </td>
          </tr>
  ` : '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,0.08);">

          <!-- HEADER: gradient + logo -->
          <tr>
            <td style="background:linear-gradient(135deg,#3b82f6 0%,#6366f1 50%,#8b5cf6 100%);background-color:#6366f1;padding:36px 32px 32px;text-align:center;">
              <img src="${APP_URL}/logo.png" alt="Coder's Den" width="64" height="64" style="width:64px;height:64px;border-radius:16px;display:block;margin:0 auto 16px;box-shadow:0 6px 16px rgba(0,0,0,0.2);" />
              <div style="color:#ffffff;font-size:20px;font-weight:800;letter-spacing:-0.3px;">Coder's Den EduTrack</div>
              <div style="color:rgba(255,255,255,0.85);font-size:13px;font-weight:500;margin-top:4px;">Nền tảng học tập &amp; quản lý thông minh</div>
            </td>
          </tr>

          <!-- ICON -->
          <tr>
            <td align="center" style="padding:28px 32px 0;">
              <div style="width:56px;height:56px;border-radius:50%;background:#eff6ff;display:inline-block;line-height:56px;text-align:center;font-size:26px;">
                ${icon}
              </div>
            </td>
          </tr>

          <!-- TITLE & CONTENT -->
          <tr>
            <td style="padding:20px 36px 8px;text-align:center;">
              <div style="font-size:19px;font-weight:800;color:#0f172a;margin-bottom:10px;">${title}</div>
              <div style="font-size:14.5px;color:#64748b;line-height:1.7;">
                ${greeting}<br/><br/>
                ${message}
              </div>
            </td>
          </tr>

          <!-- CTA BUTTON -->
          <tr>
            <td align="center" style="padding:24px 36px 8px;">
              <a href="${ctaLink}" target="_blank"
                 style="display:inline-block;background:linear-gradient(135deg,#3b82f6,#6366f1);background-color:#3b82f6;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;padding:14px 40px;border-radius:50px;box-shadow:0 6px 16px rgba(59,130,246,0.35);">
                ${ctaText}
              </a>
            </td>
          </tr>

          ${warningSection}

          <!-- FOOTER -->
          <tr>
            <td style="padding:28px 36px 32px;text-align:center;border-top:1px solid #f1f5f9;margin-top:24px;">
              <div style="font-size:11.5px;color:#cbd5e1;font-weight:600;letter-spacing:0.3px;padding-top:20px;">
                © ${new Date().getFullYear()} CODER'S DEN EDUTRACK. ALL RIGHTS RESERVED.
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function mailFailure(error) {
  if (error.code === "EAUTH" || [534, 535].includes(error.responseCode)) return "authentication";
  if (["ECONNECTION", "ETIMEDOUT", "ESOCKET", "EDNS", "ETLS"].includes(error.code)) return "connection";
  if (error.code === "EENVELOPE") return "recipient";
  if ([421, 450, 451, 452, 454].includes(error.responseCode)) return "temporary";
  return "delivery";
}

async function verifyEmailTransport(timeoutMs) {
  try {
    await createTransporter(timeoutMs).verify();
    return { success: true };
  } catch (error) {
    return { success: false, failure: mailFailure(error) };
  }
}

/**
 * Send email using Gmail SMTP
 * @param {Object} options
 * @param {string} options.to - Recipient email
 * @param {string} options.subject - Email subject
 * @param {string} options.html - Email HTML content
 * @returns {Promise<Object>} - { success: boolean, messageId?: string, error?: string }
 */
async function sendEmail({ to, additionalRecipients = [], subject, html, text, privateLog = false, timeoutMs, senderName = 'Coder’s Den Campus' }) {
  try {
    if (additionalRecipients.length) {
      const accepted = [];
      let failure;
      for (const address of [to, ...additionalRecipients]) {
        const result = await sendEmail({ to: address, subject, html, text, privateLog: true, timeoutMs, senderName });
        if (result.success) accepted.push(address);
        else failure = result;
      }
      if (!accepted.length) return failure;
      return { success: true, partial: Boolean(failure), accepted };
    }
    const transporter = createTransporter(timeoutMs);

    const delivery = await transporter.sendMail({
      from: { name: senderName, address: gmailUser.value().trim() },
      to,
      subject,
      html,
      text,
    });

    if (!privateLog) console.log(`✅ Email sent to ${to}: ${subject}`);
    return delivery.accepted?.length ? { success: true } : { success: false, failure: 'delivery' };
  } catch (error) {
    if (!privateLog) console.error(`❌ Failed to send email to ${to}:`, error.message);
    return { success: false, error: error.message, failure: mailFailure(error) };
  }
}

/**
 * Get student info from Firestore
 * @param {string} studentId - Student user ID
 * @returns {Promise<Object>} - Student data including personalEmail
 */
async function getStudentInfo(studentId) {
  const doc = await getFirestore().collection("users").doc(studentId).get();
  return doc.exists ? doc.data() : null;
}

/**
 * Get list of students from class
 * @param {string} classId - Class document ID
 * @returns {Promise<Array>} - Array of student objects with personalEmail
 */
async function getStudentsFromClass(classId) {
  const classDoc = await getFirestore().collection("classes").doc(classId).get();

  if (!classDoc.exists) {
    console.warn(`Class ${classId} not found`);
    return [];
  }

  const classData = classDoc.data();
  const studentIds = classData.studentIds || [];

  if (studentIds.length === 0) {
    return [];
  }

  // Fetch all students in parallel
  const studentPromises = studentIds.map(async (uid) => {
    const userDoc = await getFirestore().collection("users").doc(uid).get();
    if (userDoc.exists) {
      return { id: uid, ...userDoc.data() };
    }
    return null;
  });

  const students = await Promise.all(studentPromises);
  return students.filter(Boolean).filter(s => s.personalEmail);
}

/**
 * Get students assigned to a capstone project
 * @param {Object} projectData - Capstone project document data
 * @returns {Promise<Array>} - Array of student objects with personalEmail
 */
async function getStudentsFromCapstoneProject(projectData) {
  const students = [];

  // Get from assignedStudentIds field
  const assignedIds = projectData.assignedStudentIds || [];

  // Get from groups array
  const groupMemberIds = [];
  if (projectData.groups && Array.isArray(projectData.groups)) {
    projectData.groups.forEach(group => {
      if (group.memberIds) {
        groupMemberIds.push(...group.memberIds);
      }
    });
  }

  // Combine and deduplicate
  const allIds = [...new Set([...assignedIds, ...groupMemberIds])];

  if (allIds.length === 0) {
    return [];
  }

  // Fetch students
  const studentPromises = allIds.map(async (uid) => {
    const userDoc = await getFirestore().collection("users").doc(uid).get();
    if (userDoc.exists) {
      return { id: uid, ...userDoc.data() };
    }
    return null;
  });

  const fetchedStudents = await Promise.all(studentPromises);
  return fetchedStudents.filter(Boolean).filter(s => s.personalEmail);
}

/**
 * Get assignment details
 * @param {string} assignmentId - Assignment document ID
 * @returns {Promise<Object>} - Assignment data
 */
async function getAssignmentInfo(assignmentId) {
  const doc = await getFirestore().collection("assignments").doc(assignmentId).get();
  return doc.exists ? { id: doc.id, ...doc.data() } : null;
}

/**
 * Get exam details
 * @param {string} examId - Exam document ID
 * @returns {Promise<Object>} - Exam data
 */
async function getExamInfo(examId) {
  const doc = await getFirestore().collection("exams").doc(examId).get();
  return doc.exists ? { id: doc.id, ...doc.data() } : null;
}

/**
 * Get capstone project details
 * @param {string} projectId - Capstone project document ID
 * @returns {Promise<Object>} - Project data
 */
async function getCapstoneProjectInfo(projectId) {
  const doc = await getFirestore().collection("capstone_projects").doc(projectId).get();
  return doc.exists ? { id: doc.id, ...doc.data() } : null;
}

module.exports = {
  sendEmail,
  verifyEmailTransport,
  buildEmailTemplate,
  getStudentInfo,
  getStudentsFromClass,
  getStudentsFromCapstoneProject,
  getAssignmentInfo,
  getExamInfo,
  getCapstoneProjectInfo,
  APP_URL,
};
