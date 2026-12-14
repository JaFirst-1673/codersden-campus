import { submissionFileHref } from '../services/firebase/submissionFiles';
import { ComponentBrand } from './BrandLogo';
import ContentArt from './common/ContentArt';
import PublishedRichText from './PublishedRichText';
import PaperRichHtml from './PaperRichHtml';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import '../styles/examResultReview.css';
import { QuestionImageGallery } from './QuestionImages';
import ProtectedPdfViewer from './ProtectedPdf/ProtectedPdfViewer';
import { allowsExternalWork, formatParts } from '../services/proctoring/examFormats';
import { questionExcluded, scoreMC } from '../services/proctoring/examControls';
import { prepareContentHtml } from '../utils/prepareContentHtml';
/* --- File: src/components/ExamResultModal.js (UPGRADED v3.0 — FULLSCREEN DETAIL) --- */
import { isPublishedExamResult } from '../utils/learnerWorkStatus';
import React, { useMemo, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Typography, Tag, Alert } from 'antd';
import {
    ArrowLeftOutlined, CheckCircleOutlined,
    CloseCircleOutlined, MinusCircleOutlined,
} from '@ant-design/icons';
import {
    MessageOutlined, WarningOutlined, FileTextOutlined, CodeOutlined, FormOutlined, LinkOutlined,
    BarChartOutlined, BulbOutlined,
} from '../theme/outlinedIcons';

const { Text } = Typography;

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const C = {
    indigo: '#6366f1', indigoBg: '#eef2ff', indigoBorder: '#c7d2fe',
    blue: '#3b82f6', blueBg: '#dbeafe',
    emerald: '#10b981', emeraldBg: '#d1fae5',
    amber: '#f59e0b', amberBg: '#fef3c7',
    red: '#ef4444', redBg: '#fee2e2',
    purple: '#8b5cf6', purpleBg: '#f3e8ff',
    orange: '#f97316', orangeBg: '#fff7ed',
    slate900: '#0f172a', slate800: '#1e293b', slate700: '#334155', slate600: '#475569',
    slate500: '#64748b', slate400: '#94a3b8', slate300: '#cbd5e1',
    slate200: '#e2e8f0', slate100: '#f1f5f9', slate50: '#f8fafc',
};

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const fmt = (text) => {
    if (typeof text !== 'string') return '';
    let t = text.replace(/```(\w*)([\s\S]*?)```/g, (_, lang, code) =>
        `<div style="background:${C.slate900};color:#f8fafc;padding:14px;border-radius:10px;font-family:'JetBrains Mono',monospace;margin:8px 0;overflow-x:auto"><strong style="color:#38bdf8;font-size:11px;text-transform:uppercase">${lang || 'code'}</strong><pre style="margin:4px 0 0;white-space:pre-wrap;font-size:13px">${code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').trim()}</pre></div>`
    );
    if (!/<[a-z]/i.test(t)) t = t.replace(/\n/g, '<br>');
    return t;
};
const Html = ({ s, style }) => <PaperRichHtml html={sanitizeRichHtml(prepareContentHtml(fmt(s)))} style={{ lineHeight: 1.7, color: C.slate700, fontSize: 14, ...style }} />;

function QuestionPrompt({ question }) {
    return <div className="erm3-question-prompt">
        <div className="review-section-label">Đề bài</div>
        <Html s={question.questionText || question.prompt || question.description} />
        <QuestionImageGallery images={question.questionImages || []} />
    </div>;
}

function CodeListing({ value }) {
    const files = typeof value === 'string' ? [['', value]]
        : [['Python', value?.python], ['C++', value?.cpp], ['HTML', value?.html], ['CSS', value?.css], ['JavaScript', value?.js]];
    const filled = files.filter(([, code]) => typeof code === 'string' && code.trim());
    return filled.length ? filled.map(([label, code]) => (
        <div key={label} className="erm3-code-listing">
            {label && <span>{label}</span>}
            <pre><code>{code}</code></pre>
        </div>
    )) : <p className="erm3-no-answer">Không có bài làm</p>;
}

const gradeMeta = (pct) => {
    if (pct >= 85) return { letter: 'A', label: 'Xuất sắc' };
    if (pct >= 70) return { letter: 'B', label: 'Giỏi' };
    if (pct >= 55) return { letter: 'C', label: 'Khá' };
    if (pct >= 40) return { letter: 'D', label: 'Trung bình' };
    return              { letter: 'F', label: 'Cần cố gắng' };
};

const resultNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format;
const reviewStatuses = {
    correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', excluded: 'Không tính điểm',
};

const questionGroupLabels = { MC: 'Trắc nghiệm', Essay: 'Tự luận', Code: 'Lập trình' };

function questionReviewStatus(question, answers) {
    if (question.notice?.excluded) return 'excluded';
    if (question.type !== 'MC') return 'partial';
    const answer = answers?.[question.originalIndex];
    return !answer ? 'blank' : answer === question.correctAnswer ? 'correct' : 'wrong';
}

function QuestionNotice({ notice }) {
    return notice && <Alert className="erm3-penalty" type="info" showIcon
        message={notice.excluded ? 'Câu này không tính điểm' : 'Đính chính của giám thị'} description={notice.text} />;
}

function ComponentChart({ sections }) {
    return <ul className="erm3-component-chart">
        {sections.map(({ label, score, max }) => {
            const pct = max > 0 ? Math.min(100, Math.max(0, Math.round(score / max * 100))) : 0;
            return <li key={label}>
                <div><strong>{label}</strong><span><b>{resultNumber(score)}</b> / {resultNumber(max)}</span></div>
                <span className="erm3-meter" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
            </li>;
        })}
    </ul>;
}

// ─── MC QUESTION BLOCK ────────────────────────────────────────────────────────
export const MCBlock = ({ q, idx, result, parentReport }) => {
    const studentAns = result.answers?.mcAnswers?.[q.originalIndex];
    const correct = q.correctAnswer;
    const isCorrect = Boolean(studentAns) && studentAns === correct;
    const isBlank = !studentAns;
    const excluded = q.notice?.excluded;

    const blockClass = `erm3-qblock${isBlank ? '' : isCorrect ? ' correct' : ' wrong'}`;
    const headColor = isBlank ? C.slate500 : isCorrect ? '#065f46' : '#991b1b';
    const pointPerQ = q.pointPerQ;
    const points = pointPerQ == null ? null : Number(pointPerQ.toFixed(3));

    const opts = ['A', 'B', 'C', 'D', 'E'].filter(o => q[`option${o}`] || q.optionImages?.[o]?.length);

    return (
        <div id={`q-${idx}`} className={`${blockClass} erm3-scroll-anchor`} tabIndex={-1}>
            <div className="erm3-qblock-head">
                <div style={{ width: 36, height: 36, borderRadius: 10, background: isBlank ? C.slate100 : isCorrect ? '#dcfce7' : C.redBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: `1.5px solid ${isBlank ? C.slate200 : isCorrect ? '#86efac' : '#fca5a5'}` }}>
                    {isBlank ? <MinusCircleOutlined style={{ color: C.slate400, fontSize: 16 }} />
                             : isCorrect ? <CheckCircleOutlined style={{ color: C.emerald, fontSize: 16 }} />
                             : <CloseCircleOutlined style={{ color: C.red, fontSize: 16 }} />}
                </div>
                <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, color: headColor, fontSize: 14 }}>
                        Câu {idx + 1} — Trắc nghiệm
                        {isBlank && <Tag style={{ marginLeft: 8, borderRadius: 16, background: C.slate100, color: C.slate500, border: 'none', fontWeight: 700, fontSize: 10 }}>Bỏ trống</Tag>}
                    </div>
                    <div style={{ fontSize: 11.5, color: isBlank ? C.slate400 : isCorrect ? '#166534' : '#b91c1c', fontWeight: 600 }}>
                        {isBlank ? 'Không chọn đáp án' : isCorrect ? 'Đúng' : 'Sai'}
                    </div>
                </div>
                {!excluded && points != null && <div style={{ textAlign: 'right', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                    <span style={{ fontSize: 20, fontWeight: 700, color: isCorrect ? C.emerald : isBlank ? C.slate400 : C.red }}>{isCorrect ? points : 0}</span>
                    <span style={{ fontSize: 11, color: C.slate400 }}> / {points}</span>
                </div>}
            </div>

            <div className="erm3-qblock-body">
                <QuestionNotice notice={q.notice} />
                {/* Đề câu hỏi */}
                <QuestionPrompt question={q} />

                <div className="review-answer-summary"><span>{parentReport ? 'Học viên chọn' : 'Bạn chọn'} <strong>{studentAns || '—'}</strong></span><span>Đáp án đúng <strong>{correct || '—'}</strong></span></div>
                <div className="review-section-label">CÁC PHƯƠNG ÁN</div>
                {/* Các phương án */}
                {opts.map(opt => {
                    const optText = q[`option${opt}`];
                    const isThisCorrect = opt === correct;
                    const isStudentChoice = opt === studentAns;
                    let cls = 'neutral';
                    if (isThisCorrect) cls = 'correct';
                    else if (isStudentChoice && !isThisCorrect) cls = 'wrong';

                    return (
                        <div key={opt} className={`erm3-opt ${cls}`}>
                            <div style={{ width: 28, height: 28, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, fontFamily: "var(--ui-font, Inter, sans-serif)", background: isThisCorrect ? '#dcfce7' : isStudentChoice ? C.redBg : '#fff', color: isThisCorrect ? '#065f46' : isStudentChoice ? '#991b1b' : C.slate500, border: `1.5px solid ${isThisCorrect ? '#86efac' : isStudentChoice ? '#fca5a5' : C.slate200}` }}>
                                {opt}
                            </div>
                            <div className="erm3-option-content" style={{ color: isThisCorrect ? '#065f46' : isStudentChoice ? '#991b1b' : C.slate700, fontWeight: isThisCorrect || isStudentChoice ? 700 : 400 }}>
                                {optText}<QuestionImageGallery images={q.optionImages?.[opt]} />
                            </div>
                            {isThisCorrect && <Tag style={{ borderRadius: 16, background: C.emeraldBg, color: '#065f46', border: 'none', fontWeight: 700, fontSize: 10 }}>✓ Đáp án</Tag>}
                            {isStudentChoice && !isThisCorrect && <Tag style={{ borderRadius: 16, background: C.redBg, color: '#991b1b', border: 'none', fontWeight: 700, fontSize: 10 }}>{parentReport ? 'Học viên chọn' : 'Bạn chọn'}</Tag>}
                        </div>
                    );
                })}

                {/* Giải thích */}
                {q.explanation && (
                    <div className="erm3-explain">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8, fontWeight: 700, color: '#92400e', fontSize: 13 }}>
                            <BulbOutlined style={{ color: C.amber }} /> Giải thích đáp án
                        </div>
                        <Html s={q.explanation} style={{ color: '#78350f' }} />
                    </div>
                )}
            </div>
        </div>
    );
};

// ─── ESSAY / CODE BLOCK ───────────────────────────────────────────────────────
export const SubjectiveBlock = ({ q, idx, result, type, parentReport }) => {
    const answers = result.answers || {};
    const grades  = result.itemizedGrades || {};
    const studentAns = type === 'Essay' ? answers.essayAnswers?.[q.originalIndex] : answers.codeAnswers?.[q.originalIndex];
    const gradeObj   = type === 'Essay' ? grades.essayGrades?.[q.originalIndex] : grades.codeGrades?.[q.originalIndex];
    const score   = gradeObj?.score ?? null;
    const maxScore = q.maxScore || q.maxPoints || 0;
    const feedback = gradeObj?.feedback;
    const pct = maxScore > 0 && score != null ? Math.round((score / maxScore) * 100) : null;
    const col = pct == null ? C.slate400 : pct >= 70 ? C.emerald : pct >= 40 ? C.amber : C.red;
    const isCode = type === 'Code';

    return (
        <div id={`q-${idx}`} className="erm3-qblock erm3-scroll-anchor" tabIndex={-1}>
            <div className="erm3-qblock-head">
                <div style={{ width: 36, height: 36, borderRadius: 10, background: isCode ? C.emeraldBg : C.purpleBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {isCode ? <CodeOutlined style={{ color: C.emerald, fontSize: 16 }} /> : <FileTextOutlined style={{ color: C.purple, fontSize: 16 }} />}
                </div>
                <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, color: C.slate900, fontSize: 14 }}>Câu {idx + 1} — {isCode ? 'Lập trình' : 'Tự luận'}</div>
                    <div style={{ fontSize: 11.5, color: C.slate500, fontWeight: 600 }}>
                        {q.notice?.excluded ? 'Không tính điểm' : score != null ? `Điểm thành phần: ${score} / ${maxScore}` : 'Giáo viên chưa chấm điểm thành phần này'}
                    </div>
                </div>
                {score != null && !q.notice?.excluded && (
                    <div style={{ textAlign: 'right', fontFamily: "var(--ui-font, Inter, sans-serif)" }}>
                        <span style={{ fontSize: 22, fontWeight: 700, color: col }}>{score}</span>
                        <span style={{ fontSize: 11, color: C.slate400 }}> / {maxScore}</span>
                    </div>
                )}
            </div>

            <div className="erm3-qblock-body">
                <QuestionNotice notice={q.notice} />
                {/* Đề bài */}
                <QuestionPrompt question={q} />
                {isCode && q.starterCode && <div className="erm3-starter-code">
                    <div className="review-section-label">Mã khởi đầu</div>
                    <CodeListing value={q.starterCode} />
                </div>}

                {/* Bài làm */}
                <div style={{ marginBottom: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: C.slate500, textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8 }}>{parentReport ? 'Bài làm của học viên' : 'Bài làm của bạn'}</div>
                    {isCode ? <CodeListing value={studentAns} /> : studentAns ? (
                        <div className="erm3-question-prompt" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.7 }}>
                            {studentAns}
                        </div>
                    ) : (
                        <div style={{ background: C.slate50, padding: 16, borderRadius: 10, border: `1px dashed ${C.slate200}`, textAlign: 'center', color: C.slate400, fontStyle: 'italic' }}>
                            Không có bài làm
                        </div>
                    )}
                </div>

                {q.explanation && <section className="erm3-explain"><div className="review-section-label"><BulbOutlined /> GIẢI THÍCH & HƯỚNG DẪN GIẢI</div><Html s={q.explanation} /></section>}
                {q.sampleAnswer && q.sampleAnswer !== q.explanation && <section className="erm3-explain">
                    <div className="review-section-label">Bài giải tham khảo</div><Html s={q.sampleAnswer} />
                </section>}
                {/* Nhận xét thành phần */}
                {feedback && (
                    <div style={{ background: C.indigoBg, border: `1px solid ${C.indigoBorder}`, borderRadius: 10, padding: 14 }}>
                        <div style={{ fontWeight: 700, color: C.indigo, fontSize: 12.5, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}><MessageOutlined /> Nhận xét của giáo viên cho câu này</div>
                        <Text style={{ color: '#3730a3', fontSize: 13.5 }}>{feedback}</Text>
                    </div>
                )}
            </div>
        </div>
    );
};

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────
function ExamResultModal({ open, onCancel, exam, result, reportStudentName }) {
    const parentReport = Boolean(reportStudentName);
    const [activeSection, setActiveSection] = useState('erm3-overview');

    const dialogRef = useRef(null);
    const resultAvailable = open && Boolean(exam && result);

    useEffect(() => {
        if (!resultAvailable) return;
        const dialog = dialogRef.current;
        const overflow = document.body.style.overflow;
        setActiveSection('erm3-overview');
        dialog.showModal();
        document.body.style.overflow = 'hidden';
        return () => {
            dialog.close();
            document.body.style.overflow = overflow;
        };
    }, [resultAvailable]);

    const dismissWithEscape = event => {
        event.preventDefault();
        onCancel();
    };

    const allQuestions = useMemo(() => {
        if (!exam) return [];
        const out = [];
        const totalPoints = exam.totalPoints || 10;
        const mcCount = exam.mcQuestions?.length || 0;
        const essCount = exam.essayQuestions?.length || 0;
        const isCombined = formatParts(exam.examFormat).length > 1;
        const notices = result?.questionNoticesAtGrading;
        const gradingExam = { questionNotices: notices };
        const activeCount = mcCount - (exam.mcQuestions || []).filter((_, i) => questionExcluded(gradingExam, 'MC', i)).length;

        // Points per MC question
        const mcTotal = isCombined ? (exam.points_mc || 0) : (exam.examFormat === 'mc' || exam.examFormat === 'hkico' ? totalPoints : 0);
        const pointPerMC = exam.examFormat !== 'hkico' && activeCount > 0 ? mcTotal / activeCount : null;

        (exam.mcQuestions || []).forEach((q, i) => out.push({ ...q, type: 'MC', originalIndex: i, pointPerQ: pointPerMC, notice: notices?.[`MC_${i}`] }));
        (exam.essayQuestions || []).forEach((q, i) => {
            const maxScore = exam.essayQuestions.length === 1
                ? (isCombined ? (exam.points_essay || 0) : totalPoints)
                : (isCombined ? (exam.points_essay || 0) / essCount : totalPoints / essCount);
            out.push({ ...q, type: 'Essay', originalIndex: i, maxScore, notice: notices?.[`Essay_${i}`] });
        });
        (exam.codeProblems || []).forEach((q, i) => {
            const codeTotal = isCombined ? (exam.points_code || 0) : totalPoints;
            const cnt = exam.codeProblems.length;
            out.push({ ...q, type: 'Code', originalIndex: i, maxScore: cnt > 0 ? codeTotal / cnt : 0, notice: notices?.[`Code_${i}`] });
        });
        return out;
    }, [exam, result?.questionNoticesAtGrading]);

    const stats = useMemo(() => {
        if (!exam || !result) return null;
        const total = exam.totalPoints || 10;
        const score = result.score ?? result.totalScore ?? 0;
        const pct   = Math.min(100, Math.max(0, (score / total) * 100));
        const grade = gradeMeta(pct);
        const mcQs  = exam.mcQuestions || [];
        const mcAns = result.answers?.mcAnswers || [];
        const counts = { correct: 0, wrong: 0, blank: 0, excluded: 0 };
        allQuestions.filter(q => q.type === 'MC').forEach(q => { counts[questionReviewStatus(q, mcAns)]++; });
        const mcScore = result.itemizedGrades?.mcScore ?? (exam.examFormat === 'hkico' || !mcQs.length ? null
            : scoreMC({ ...exam, questionNotices: result.questionNoticesAtGrading }, mcAns));
        const essayScore = (result.itemizedGrades?.essayGrades || []).reduce((a, g) => a + (g?.score || 0), 0);
        const codeScore  = (result.itemizedGrades?.codeGrades  || []).reduce((a, g) => a + (g?.score || 0), 0);
        const linkScore  = result.itemizedGrades?.linkGrade?.score || 0;
        const sections = [];
        const combined = formatParts(exam.examFormat).length > 1;
        if (mcScore != null) sections.push({ label: 'Trắc nghiệm', score: mcScore, max: combined ? Number(exam.points_mc ?? 0) : total });
        if ((exam.essayQuestions || []).length > 0 || result.itemizedGrades?.essayGrades?.length) sections.push({ label: 'Tự luận', score: essayScore, max: exam.points_essay || (combined ? essayScore : total) });
        if ((exam.codeProblems || []).length > 0 || result.itemizedGrades?.codeGrades?.length) sections.push({ label: 'Lập trình', score: codeScore, max: exam.points_code || (combined ? codeScore : total) });
        const fileMax = combined ? exam.points_file || 0 : total;
        if (allowsExternalWork(exam))         sections.push({ label: 'Nộp link/file',    score: linkScore,  max: fileMax });
        return { total, score, pct, grade, counts, mcTotal: mcQs.length, sections, fileMax };
    }, [exam, result, allQuestions]);

    if (!open || !exam || !result) return null;

    if (!isPublishedExamResult(result)) {
        return createPortal(
            <div className="erm3-root">
                <dialog ref={dialogRef} className="erm3-overlay erm3-pending" aria-label="Kết quả bài thi" onCancel={dismissWithEscape}>
                    <button className="erm3-back" type="button" onClick={onCancel}><ArrowLeftOutlined aria-hidden="true" /> <span>Quay lại</span></button>
                    <div className="erm3-pending-card">
                        <ComponentBrand />
                        <h2>{exam.title}</h2>
                        <Alert type="info" showIcon message="Đã nhận bài làm — chờ công bố kết quả" description="Giáo viên sẽ công bố điểm, điểm từng phần và nhận xét sau khi hoàn tất chấm bài." />
                    </div>
                </dialog>
            </div>, document.body
        );
    }

    const penalty = result.penalty;
    const hasPenalty = penalty?.pointsDeducted > 0;

    const parts = formatParts(exam.examFormat);
    const hasFile = parts.includes('file_upload');
    const hasLink = parts.includes('file_link');
    const hasExternalWork = hasFile || hasLink;
    const externalLabel = hasFile && hasLink ? 'Nộp link hoặc file' : hasFile ? 'Nộp file' : 'Nộp link';
    const questionLinks = allQuestions.map((question, index) => {
        const status = questionReviewStatus(question, result.answers?.mcAnswers);
        return { key: `q-${index}`, number: index + 1, status, type: question.type };
    });
    if (hasExternalWork && exam.answerKeyAvailable !== false) questionLinks.push({ key: 'erm3-external-work', number: questionLinks.length + 1, status: 'partial', type: 'FileLink' });
    const questionGroups = Object.entries({ ...questionGroupLabels, FileLink: externalLabel }).map(([type, label]) => ({
        type, label, questions: questionLinks.filter(question => question.type === type),
    })).filter(group => group.questions.length > 0);
    const questionKinds = Object.entries(reviewStatuses).filter(([status]) => questionLinks.some(question => question.status === status));
    const firstReview = questionLinks.find(question => question.status === 'wrong' || question.status === 'blank');

    const hasExamMaterial = Boolean(exam.content || exam.promptPdf);
    const scrollToSection = key => {
        setActiveSection(key);
        const target = dialogRef.current?.querySelector(`#${key}`);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: 'start' });
    };

    return createPortal(
        <div className="erm3-root">
            <dialog ref={dialogRef} className="erm3-overlay" aria-labelledby="erm3-exam-title" onCancel={dismissWithEscape}>
                <header className="erm3-topbar">
                    <button className="erm3-back" type="button" aria-label="Đóng kết quả bài thi" onClick={onCancel}>
                        <ArrowLeftOutlined aria-hidden="true" /> <span>Quay lại</span>
                    </button>
                    <ComponentBrand />
                    <div className="erm3-title">
                        <span>{parentReport ? 'Báo cáo gửi phụ huynh' : 'Kết quả bài thi'}</span>
                        <h1 id="erm3-exam-title">{exam.title}</h1>
                        {exam.paperCode && <span>Mã đề {exam.paperCode}</span>}
                        {parentReport && <span>{reportStudentName}</span>}
                    </div>
                    <span className="erm3-header-meta">{questionLinks.length > 0 && `${questionLinks.length} câu hỏi · `}{resultNumber(stats.total)} điểm tối đa</span>
                </header>
                <div className="erm3-body">
                    <nav className="erm3-sidebar" aria-label="Điều hướng kết quả bài thi">
                        <div className="erm3-nav-sections">
                            <button type="button" className="erm3-nav-item" aria-current={activeSection === 'erm3-overview' ? 'location' : undefined}
                                onClick={() => scrollToSection('erm3-overview')}><BarChartOutlined aria-hidden="true" /> Tổng quan</button>
                            <button type="button" className="erm3-nav-item" aria-current={activeSection === 'erm3-feedback' ? 'location' : undefined}
                                onClick={() => scrollToSection('erm3-feedback')}><MessageOutlined aria-hidden="true" /> Nhận xét</button>
                            {hasExamMaterial && <button type="button" className="erm3-nav-item" aria-current={activeSection === 'erm3-material' ? 'location' : undefined}
                                onClick={() => scrollToSection('erm3-material')}><FileTextOutlined aria-hidden="true" /> Đề chung</button>}
                            {firstReview && <button type="button" className="erm3-nav-item erm3-nav-review" onClick={() => scrollToSection(firstReview.key)}>
                                <FormOutlined aria-hidden="true" /> Cần xem lại
                            </button>}
                        </div>
                        {questionLinks.length > 0 && <div className="erm3-nav-questions">
                            <div className="erm3-nav-heading">Câu hỏi <span>{questionLinks.length}</span></div>
                            <div className="erm3-question-groups">
                                {questionGroups.map(({ type, label, questions }) => (
                                    <section className="erm3-question-group" key={type} data-type={type} aria-labelledby={`erm3-group-${type}`}>
                                        <h2 id={`erm3-group-${type}`}>{label} <span>{questions.length} câu</span></h2>
                                        <div className="erm3-question-grid">
                                            {questions.map(({ key, number, status }) => {
                                                const buttonLabel = `Câu ${number} · ${status === 'partial' ? label : reviewStatuses[status]}`;
                                                return <button type="button" key={key} className={`erm3-q-pill ${status}`}
                                                    title={buttonLabel} aria-label={buttonLabel}
                                                    aria-current={activeSection === key ? 'location' : undefined} onClick={() => scrollToSection(key)}>
                                                    {number}
                                                </button>;
                                            })}
                                        </div>
                                    </section>
                                ))}
                            </div>
                            {questionKinds.length > 0 && <ul className="erm3-nav-legend">
                                {questionKinds.map(([status, label]) => <li className={status} key={status}>{label}</li>)}
                            </ul>}
                        </div>}
                    </nav>

                    <main className="erm3-main">
                        <section id="erm3-overview" className="erm3-scroll-anchor" aria-labelledby="erm3-overview-label" tabIndex={-1}>
                            {exam.answerKeyAvailable === false && <Alert type="info" showIcon message="Đáp án và chi tiết từng câu sẽ mở sau khi kỳ thi kết thúc." />}
                            {hasPenalty && (
                                <Alert className="erm3-penalty" message="Bài thi bị trừ điểm vi phạm quy chế"
                                    description={<span>Hệ thống giám sát ghi nhận vi phạm. Bài thi bị trừ <strong>{penalty.pointsDeducted}</strong> điểm.</span>}
                                    type="error" showIcon icon={<WarningOutlined />} />
                            )}
                            <div className="erm3-summary">
                                <section className="erm3-score-hero">
                                    <div>
                                        <h2 id="erm3-overview-label">Tổng điểm</h2>
                                        <p className="erm3-score-number"><strong>{resultNumber(stats.score)}</strong><span> / {resultNumber(stats.total)}</span></p>
                                    </div>
                                    <div className="erm3-score-meta">
                                        <span><b>{stats.grade.letter}</b> {stats.grade.label}</span>
                                        <span>{Math.round(stats.pct)}% tổng điểm</span>
                                    </div>
                                    <span className="erm3-meter" aria-hidden="true"><span style={{ width: `${stats.pct}%` }} /></span>
                                </section>
                                {(stats.sections.length > 0 || stats.mcTotal > 0) && (
                                    <section className="erm3-breakdown" aria-label="Điểm theo từng phần">
                                        {stats.sections.length > 0 && <div>
                                            <h2>Điểm thành phần</h2>
                                            <ComponentChart sections={stats.sections} />
                                        </div>}
                                        {stats.mcTotal > 0 && <div>
                                            <h2>Trắc nghiệm <span>{stats.mcTotal} câu</span></h2>
                                            <dl className="erm3-mc-stats">
                                                {[
                                                    'correct', 'wrong', 'blank', ...(stats.counts.excluded ? ['excluded'] : []),
                                                ].map(status => <div className={status} key={status}><dt>{reviewStatuses[status]}</dt><dd>{stats.counts[status]}</dd></div>)}
                                            </dl>
                                        </div>}
                                    </section>
                                )}
                            </div>
                        </section>

                        {hasExamMaterial && (
                            <section id="erm3-material" className="erm3-card erm3-scroll-anchor" aria-labelledby="erm3-material-title" tabIndex={-1}>
                                <div className="erm3-card-head"><h2 id="erm3-material-title">Đề chung và tài liệu đính kèm</h2></div>
                                <div className="erm3-card-body">
                                    {exam.content && <Html s={exam.content} />}
                                    {exam.promptPdf?.status === 'ready' && exam.promptPdf.pages?.length > 0
                                        ? <ProtectedPdfViewer document={exam.promptPdf} />
                                        : exam.promptPdf && <Alert type="info" message="Tài liệu PDF hiện chưa xem được." showIcon />}
                                </div>
                            </section>
                        )}

                        <section id="erm3-feedback" className="erm3-feedback erm3-scroll-anchor" aria-labelledby="erm3-feedback-title" tabIndex={-1}>
                            <span className="erm3-feedback-art"><ContentArt name="messages" /></span>
                            <div>
                                <h2 id="erm3-feedback-title">Nhận xét của giáo viên</h2>
                                {result.generalFeedback ? <PublishedRichText value={result.generalFeedback} /> : <p>Giáo viên chưa để lại nhận xét tổng thể.</p>}
                            </div>
                        </section>

                        {/* ── QUESTIONS ───────────────────────────────────── */}
                        {questionLinks.length > 0 && (
                            <div>
                                <h2 className="erm3-review-title">
                                    <FormOutlined aria-hidden="true" /> Chi tiết từng câu hỏi <span>{questionLinks.length} câu</span>
                                </h2>
                                {allQuestions.map((q, i) =>
                                    q.type === 'MC'
                                        ? <MCBlock key={i} q={q} idx={i} result={result} parentReport={parentReport} />
                                        : <SubjectiveBlock key={i} q={q} idx={i} result={result} type={q.type} parentReport={parentReport} />
                                )}
                                {hasExternalWork && (
                                    <section id="erm3-external-work" className="erm3-card erm3-scroll-anchor"
                                        aria-labelledby="erm3-external-title" tabIndex={-1}>
                                        <div className="erm3-card-head">
                                            <h3 id="erm3-external-title"><LinkOutlined aria-hidden="true" /> Câu {questionLinks.length} — {externalLabel}</h3>
                                            {result.itemizedGrades?.linkGrade?.score != null && (
                                                <Tag style={{ borderRadius: 16, background: C.emeraldBg, color: '#166534', border: 'none', fontWeight: 700, fontSize: 13 }}>
                                                    {result.itemizedGrades.linkGrade.score} / {stats.fileMax} điểm
                                                </Tag>
                                            )}
                                        </div>
                                        <div className="erm3-card-body">
                                            <div style={{ background: C.indigoBg, padding: '12px 16px', borderRadius: 10, border: `1px dashed ${C.indigo}`, marginBottom: 14 }}>
                                                {result.answers?.fileLinkAnswer
                                                    ? <a href={submissionFileHref(result.answers.fileLinkAnswer)} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, fontSize: 14, wordBreak: 'break-all', color: C.indigo }}>{result.answers.fileLinkAnswer}</a>
                                                    : <Text style={{ color: C.slate400, fontStyle: 'italic' }}>Không có dữ liệu</Text>}
                                            </div>
                                            {result.itemizedGrades?.linkGrade?.feedback && (
                                                <div style={{ background: C.slate50, border: `1px solid ${C.slate200}`, borderRadius: 10, padding: 14 }}>
                                                    <Text strong style={{ color: C.indigo, display: 'block', marginBottom: 6, fontSize: 12.5 }}>Nhận xét:</Text>
                                                    <Text style={{ color: C.slate700, fontSize: 13.5 }}>{result.itemizedGrades.linkGrade.feedback}</Text>
                                                </div>
                                            )}
                                        </div>
                                    </section>
                                )}
                            </div>
                        )}
                    </main>
                </div>
            </dialog>
        </div>, document.body
    );
}

export default ExamResultModal;
