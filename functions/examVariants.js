const { HttpsError } = require('firebase-functions/v2/https');

function variantCode(exam, studentId) {
  return Object.hasOwn(exam.paperAssignments || {}, studentId) ? exam.paperAssignments[studentId] : undefined;
}

function resolveExamVariant(exam, result, studentId) {
  if (exam.paperMode !== 'multiple') return exam;
  const code = result?.paperCode || (studentId ? variantCode(exam, studentId) : undefined);
  const paper = exam.paperVariants?.find(variant => variant.code === code);
  if (!paper) throw new HttpsError('failed-precondition', 'Chưa có mã đề cho học viên. Hãy liên hệ giáo viên phụ trách.');
  return {
    ...exam,
    paperCode: code,
    content: paper.content,
    promptPdf: paper.promptPdf || null,
    mcQuestions: paper.mcQuestions || [],
    essayQuestions: paper.essayQuestions || [],
    codeProblems: paper.codeProblems || [],
    questionNotices: exam.paperQuestionNotices?.[code] || {},
  };
}

async function reserveVariant(tx, examRef, exam, studentId) {
  if (exam.paperMode !== 'multiple' || exam.paperDistribution === 'manual' || variantCode(exam, studentId)) return exam;
  const assignments = exam.paperAssignments || {};
  const counts = new Map((exam.paperVariants || []).map(paper => [paper.code, 0]));
  for (const code of Object.values(assignments)) {
    if (counts.has(code)) counts.set(code, counts.get(code) + 1);
  }
  const available = [...counts].sort((a, b) => a[1] - b[1]);
  const minimum = available[0]?.[1];
  if (minimum == null || (exam.paperDistribution === 'unique' && minimum > 0)) return exam;
  const candidates = available.filter(([, count]) => count === minimum);
  const [code] = candidates[Math.floor(Math.random() * candidates.length)];
  const paperAssignments = { ...assignments, [studentId]: code };
  tx.update(examRef, { paperAssignments });
  return { ...exam, paperAssignments };
}

module.exports = { resolveExamVariant, reserveVariant, variantCode };
