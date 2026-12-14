/**
 * riskAlertTrigger.js
 * Cloud Function: Daily risk analysis + email alerts
 * HTTP trigger - called by Cloud Scheduler
 */

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { onRequest } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions");
const nodemailer = require("nodemailer");
const { gmailUser, gmailAppPassword, APP_URL } = require("./secrets");

initializeApp();

// ── Ngưỡng (trùng với client-side RiskAnalysisPage.js) ──
const THRESHOLDS = {
    attendance: 70,
    avgScore: 5,
    submission: 70,
    pcapInactiveDays: 7,
};

const TREND_THRESHOLDS = {
    recentWindowDays: 14,
    compareWindowDays: 28,
    attendanceDropPct: 15,
    scoreDrop: 2,
    submissionDropPct: 20,
    minDataPointsForTrend: 2,
};

// ── Helpers (trùng logic với client) ──
const computeStreak = (dates) => {
    if (!dates || dates.length === 0) return 0;
    const set = new Set(dates);
    const oneDay = 86400000;
    let d = new Date(); d.setHours(0, 0, 0, 0);
    if (!set.has(d.toISOString().slice(0, 10))) d = new Date(d.getTime() - oneDay);
    let streak = 0;
    while (set.has(d.toISOString().slice(0, 10))) { streak++; d = new Date(d.getTime() - oneDay); }
    return streak;
};

const getLastActivityDate = (dates) => {
    if (!dates || dates.length === 0) return null;
    return new Date([...dates].sort().reverse()[0]);
};

const getInactiveDays = (dates) => {
    const lastDate = getLastActivityDate(dates);
    if (!lastDate) return null;
    return Math.floor((new Date() - lastDate) / (1000 * 60 * 60 * 24));
};

const detectTrend = (recentData, previousData, metric, thresholds) => {
    if (!recentData || recentData.length < thresholds.minDataPointsForTrend) return null;
    if (!previousData || previousData.length < thresholds.minDataPointsForTrend) return null;
    const recentAvg = recentData.reduce((a, b) => a + b, 0) / recentData.length;
    const previousAvg = previousData.reduce((a, b) => a + b, 0) / previousData.length;
    const isPercentage = metric === "attendance" || metric === "submission";
    if (isPercentage) {
        const drop = previousAvg - recentAvg;
        if (drop > thresholds.attendanceDropPct) return "falling";
        if (drop < -thresholds.attendanceDropPct) return "improving";
        return "stable";
    }
    if (metric === "score") {
        const drop = previousAvg - recentAvg;
        if (drop > thresholds.scoreDrop) return "falling";
        if (drop < -thresholds.scoreDrop) return "improving";
        return "stable";
    }
    return "stable";
};

// ── Tính risk cho 1 học sinh ──
const calculateStudentRisk = async (student, classIds, lessons, assignments, submissions, pcapProgress) => {
    const s = student;
    const now = new Date();

    // Lessons data
    const myLessons = lessons.filter(l => classIds.includes(l.classId));
    const presentCount = myLessons.filter(l => l.studentAttendance?.[s.key] === "present").length;
    const absentCount = myLessons.filter(l => l.studentAttendance?.[s.key] === "absent").length;
    const totalMarked = presentCount + absentCount;
    const attendanceRate = totalMarked > 0 ? Math.round((presentCount / totalMarked) * 100) : null;

    const scores = myLessons.map(l => l.studentScores?.[s.key]).filter(sc => typeof sc === "number" && !isNaN(sc));
    const avgScore = scores.length > 0 ? parseFloat((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)) : null;

    // Trends
    const recentStart = new Date(now.getTime() - TREND_THRESHOLDS.recentWindowDays * 86400000);
    const compareEnd = new Date(now.getTime() - TREND_THRESHOLDS.recentWindowDays * 86400000);
    const compareStart = new Date(compareEnd.getTime() - TREND_THRESHOLDS.recentWindowDays * 86400000);

    const recentLessons = myLessons.filter(l => { const d = new Date(l.date || l.createdAt); return d >= recentStart; });
    const compareLessons = myLessons.filter(l => { const d = new Date(l.date || l.createdAt); return d >= compareStart && d < compareEnd; });

    const recentAttendance = recentLessons.map(l => l.studentAttendance?.[s.key] === "present" ? 100 : l.studentAttendance?.[s.key] === "absent" ? 0 : null).filter(v => v !== null);
    const compareAttendance = compareLessons.map(l => l.studentAttendance?.[s.key] === "present" ? 100 : l.studentAttendance?.[s.key] === "absent" ? 0 : null).filter(v => v !== null);
    const attendanceTrend = detectTrend(recentAttendance, compareAttendance, "attendance", TREND_THRESHOLDS);

    const recentScores = recentLessons.map(l => l.studentScores?.[s.key]).filter(sc => typeof sc === "number" && !isNaN(sc));
    const compareScores = compareLessons.map(l => l.studentScores?.[s.key]).filter(sc => typeof sc === "number" && !isNaN(sc));
    const scoreTrend = detectTrend(recentScores, compareScores, "score", TREND_THRESHOLDS);

    // Submissions
    const myAssignments = assignments.filter(a => classIds.includes(a.classId) && a.dueDate);
    const pastDueAssignments = myAssignments.filter(a => new Date(a.dueDate) < now);
    const submittedIds = new Set(submissions.filter(sub => sub.studentId === s.key).map(sub => sub.assignmentId));
    const submittedCount = pastDueAssignments.filter(a => submittedIds.has(a.key)).length;
    const submissionRate = pastDueAssignments.length > 0 ? Math.round((submittedCount / pastDueAssignments.length) * 100) : null;

    const recentAssignments = myAssignments.filter(a => new Date(a.dueDate) >= recentStart);
    const compareAssignments = myAssignments.filter(a => { const d = new Date(a.dueDate); return d >= compareStart && d < compareEnd; });
    const recentSubmissionRates = recentAssignments.map(a => ({ isPast: new Date(a.dueDate) < now, isSub: submittedIds.has(a.key) })).filter(x => x.isPast).map(x => x.isSub ? 100 : 0);
    const compareSubmissionRates = compareAssignments.map(a => ({ isPast: new Date(a.dueDate) < compareEnd, isSub: submittedIds.has(a.key) })).filter(x => x.isPast).map(x => x.isSub ? 100 : 0);
    const submissionTrend = detectTrend(recentSubmissionRates, compareSubmissionRates, "submission", TREND_THRESHOLDS);

    // Trend summary
    const trends = [attendanceTrend, scoreTrend, submissionTrend].filter(t => t !== null);
    const isFalling = trends.some(t => t === "falling");

    // PCAP
    const pcapData = pcapProgress[s.key];
    const pcapDates = pcapData?.activity?.dates || [];
    const inactiveDays = getInactiveDays(pcapDates);
    const hasPcapData = pcapDates.length > 0;
    const pcapStatus = hasPcapData ? ((inactiveDays === null || inactiveDays <= THRESHOLDS.pcapInactiveDays) ? "active" : "inactive") : "none";

    // Risk factors
    let riskFactors = 0;
    if (attendanceRate !== null && attendanceRate < THRESHOLDS.attendance) riskFactors++;
    if (avgScore !== null && avgScore < THRESHOLDS.avgScore) riskFactors++;
    if (submissionRate !== null && submissionRate < THRESHOLDS.submission) riskFactors++;
    if (pcapStatus === "inactive") riskFactors++;

    const riskLevel = riskFactors >= 2 ? "high" : riskFactors === 1 ? "medium" : "low";

    return {
        studentId: s.key,
        displayName: s.displayName,
        riskLevel,
        riskFactors,
        isFalling,
        attendanceRate,
        avgScore,
        submissionRate,
        pcapStatus,
        calculatedAt: new Date(),
    };
};

// ── Gửi email cảnh báo ──
const sendAlertEmail = async (students, previousSnapshots) => {
    const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: gmailUser.value(), pass: gmailAppPassword.value() },
    });

    const now = new Date();
    const dateStr = now.toLocaleDateString("vi-VN", { day: "numeric", month: "long", year: "numeric" });

    // Categorize alerts
    const newHighRisk = [];
    const newFalling = [];
    const stillHighRisk = [];

    students.forEach(s => {
        const prev = previousSnapshots[s.studentId];
        if (s.isFalling && (!prev || !prev.isFalling)) {
            newFalling.push(s);
        }
        if (s.riskLevel === "high" && (!prev || prev.riskLevel !== "high")) {
            newHighRisk.push(s);
        }
    });

    if (newHighRisk.length === 0 && newFalling.length === 0) {
        logger.info("No risk level changes detected, skipping email");
        return { sent: false };
    }

    // Build email content
    let content = "";

    if (newHighRisk.length > 0) {
        content += "<h2 style='color:#dc2626;margin-top:0;'>CANH BAO: HOC SINH CHUYEN LEN NGUY CO CAO</h2>";
        content += "<table style='width:100%;border-collapse:collapse;margin-bottom:20px;'>";
        content += "<tr style='background:#fef2f2;'><th style='padding:10px;border:1px solid #fca5a5;text-align:left;'>Hoc sinh</th><th style='padding:10px;border:1px solid #fca5a5;text-align:center;'>Diem danh</th><th style='padding:10px;border:1px solid #fca5a5;text-align:center;'>Diem TB</th><th style='padding:10px;border:1px solid #fca5a5;text-align:center;'>Nap bai</th><th style='padding:10px;border:1px solid #fca5a5;text-align:center;'>Yeu to NC</th></tr>";
        newHighRisk.forEach(s => {
            const attendanceColor = s.attendanceRate !== null && s.attendanceRate < THRESHOLDS.attendance ? "#dc2626" : "#333";
            const scoreColor = s.avgScore !== null && s.avgScore < THRESHOLDS.avgScore ? "#dc2626" : "#333";
            const submissionColor = s.submissionRate !== null && s.submissionRate < THRESHOLDS.submission ? "#dc2626" : "#333";
            content += `<tr><td style='padding:10px;border:1px solid #fca5a5;'>${s.displayName}</td><td style='padding:10px;border:1px solid #fca5a5;text-align:center;color:${attendanceColor};'>${s.attendanceRate !== null ? s.attendanceRate + "%" : "—"}</td><td style='padding:10px;border:1px solid #fca5a5;text-align:center;color:${scoreColor};'>${s.avgScore !== null ? s.avgScore : "—"}</td><td style='padding:10px;border:1px solid #fca5a5;text-align:center;color:${submissionColor};'>${s.submissionRate !== null ? s.submissionRate + "%" : "—"}</td><td style='padding:10px;border:1px solid #fca5a5;text-align:center;'>${s.riskFactors}</td></tr>`;
        });
        content += "</table>";
    }

    if (newFalling.length > 0) {
        content += "<h2 style='color:#d97706;margin-top:0;'>CANH BAO: HOC SINH DANG TUT NHANH</h2>";
        content += "<p style='color:#92400e;'>Nhung hoc sinh nay dang co xu huong diem/bi diem thi giam rat nhanh trong 2 tuan gan nhat:</p>";
        content += "<ul>";
        newFalling.forEach(s => {
            content += `<li><strong>${s.displayName}</strong> — Diem TB: ${s.avgScore !== null ? s.avgScore : "—"}, Nap bai: ${s.submissionRate !== null ? s.submissionRate + "%" : "—"}</li>`;
        });
        content += "</ul>";
    }

    const emailHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"></head>
<body style="font-family:'Segoe UI',sans-serif;background:#f1f5f9;margin:0;padding:20px;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08);">
    <div style="background:linear-gradient(135deg,#ef4444,#f59e0b);padding:24px;text-align:center;">
      <h1 style="color:#fff;margin:0;font-size:20px;">CANH BAO NGUY CO HOC SINH</h1>
      <p style="color:rgba(255,255,255,0.9);margin:8px 0 0;">Ngay: ${dateStr}</p>
    </div>
    <div style="padding:24px;">
      <p>Xin chao Admin,</p>
      <p>He thong da tu dong phan tich va phat hien nhung thay doi sau:</p>
      ${content}
      <p>Vui long dang nhap he thong de xem chi tiet va thuc hien cac bien phap can thiep.</p>
      <a href="${APP_URL}/risk" style="display:inline-block;background:#3b82f6;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;margin-top:16px;">Xem phan tich ngay</a>
    </div>
    <div style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;text-align:center;color:#94a3b8;font-size:12px;">
      Email tu dong tu Coder's Den EduTrack Risk Alert System
    </div>
  </div>
</body>
</html>`;

    // Get admin email(s) from users collection
    const adminUsers = await getFirestore().collection("users")
        .where("role", "==", "admin")
        .where("personalEmail", "!=", null)
        .limit(5)
        .get();

    const adminEmails = [];
    adminUsers.docs.forEach(doc => {
        const email = doc.data().personalEmail;
        if (email) adminEmails.push(email);
    });

    if (adminEmails.length === 0) {
        logger.warn("No admin emails found, skipping email send");
        return { sent: false, reason: "No admin emails" };
    }

    try {
        await transporter.sendMail({
            from: `"Coder's Den EduTrack" <${gmailUser.value()}>`,
            to: adminEmails.join(", "),
            subject: `[CANH BAO] ${newHighRisk.length} hoc sinh nguy co cao, ${newFalling.length} dang tut nhanh - ${dateStr}`,
            html: emailHtml,
        });
        logger.info("Alert email sent to " + adminEmails.join(", "));
        return { sent: true, highRisk: newHighRisk.length, falling: newFalling.length };
    } catch (error) {
        logger.error("Failed to send alert email:", error.message);
        return { sent: false, error: error.message };
    }
};

// ── Cloud Scheduler HTTP Trigger ──
// Cloud Scheduler sẽ gọi function này qua HTTP POST
exports.runDailyRiskAnalysis = onRequest(async (req, res) => {
        logger.info("Starting daily risk analysis...");

        try {
            // 1. Fetch all data
            const [usersSnap, classesSnap, lessonsSnap, assignmentsSnap, submissionsSnap, pcapSnap] = await Promise.all([
                getFirestore().collection("users").where("role", "==", "student").get(),
                getFirestore().collection("classes").get(),
                getFirestore().collection("lessons").get(),
                getFirestore().collection("assignments").get(),
                getFirestore().collection("submissions").get(),
                getFirestore().collection("pcap_progress").get(),
            ]);

            const lessons = lessonsSnap.docs.map(d => ({ key: d.id, ...d.data() }));
            const assignments = assignmentsSnap.docs.map(d => ({ key: d.id, ...d.data() }));
            const submissions = submissionsSnap.docs.map(d => ({ key: d.id, ...d.data() }));
            const pcapProgress = {};
            pcapSnap.docs.forEach(d => { pcapProgress[d.id] = d.data(); });

            const classes = {};
            classesSnap.docs.forEach(d => { classes[d.id] = { ...d.data(), key: d.id }; });

            // 2. Calculate risk for each student
            const students = usersSnap.docs.map(d => ({ key: d.id, ...d.data() }));
            const riskResults = [];

            for (const student of students) {
                const studentClasses = Object.values(classes).filter(c => c.studentIds?.includes(student.key));
                const classIds = studentClasses.map(c => c.key);

                if (classIds.length === 0) continue;

                const riskData = await calculateStudentRisk(
                    student, classIds, lessons, assignments, submissions, pcapProgress
                );
                riskResults.push(riskData);
            }

            logger.info("Calculated risk for " + riskResults.length + " students");

            // 3. Load previous snapshots
            const today = new Date().toISOString().slice(0, 10);
            const prevSnapshots = {};
            const prevSnap = await getFirestore().collection("risk_snapshots")
                .where("date", "==", today)
                .limit(1)
                .get();

            if (!prevSnap.empty) {
                const data = prevSnap.docs[0].data().students || {};
                Object.entries(data).forEach(([sid, r]) => { prevSnapshots[sid] = r; });
            }

            // 4. Send alerts if needed
            const alertResult = await sendAlertEmail(riskResults, prevSnapshots);

            // 5. Save new snapshot
            const snapshotData = {};
            riskResults.forEach(r => { snapshotData[r.studentId] = r; });

            await getFirestore().collection("risk_snapshots").add({
                date: today,
                calculatedAt: new Date(),
                studentCount: riskResults.length,
                students: snapshotData,
            });

            logger.info("Daily risk analysis completed. Alert sent: " + alertResult.sent);
            res.status(200).json({ success: true, studentCount: riskResults.length, alertResult });
        } catch (error) {
            logger.error("Daily risk analysis failed:", error.message);
            res.status(500).json({ success: false, error: error.message });
        }
    }
);

module.exports = {};
