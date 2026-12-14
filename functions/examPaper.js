const { examOpensAt, examClosesAt } = require('./examSchedule');
const { withPublicCodeClass } = require('./codeClassPaper');

const metadataFields = [
  'title', 'classId', 'recipientId', 'subjectId', 'teacherId', 'hocPhan', 'lessonId', 'durationMinutes', 'dueDate', 'opensAt', 'closesAt', 'scheduleDisabled', 'examFormat',
  'totalPoints', 'requireSubmissionApproval', 'requireCamera', 'screenMonitorPeerId', 'screenFocus',
  'hkico_round', 'points_mc', 'points_essay', 'points_code', 'points_file',
];
const questionFields = {
  mcQuestions: ['questionText', 'optionA', 'optionB', 'optionC', 'optionD', 'optionE', 'questionImages', 'optionImages', 'points'],
  essayQuestions: ['prompt', 'questionText', 'questionImages', 'points'],
  codeProblems: ['title', 'description', 'prompt', 'questionImages', 'points', 'starterCode'],
};
const pick = (object, fields) => Object.fromEntries(fields.filter(field => object[field] !== undefined).map(field => [field, object[field]]));
const isPublished = result => result?.status === 'graded' && (result.isPublished ?? Boolean(result.gradedAt)) === true;


function learnerMetadata(exam) {
  return pick(exam, metadataFields);
}

function examPaper(exam, includeAnswers) {
  const paper = { ...learnerMetadata(exam), ...pick(exam, ['content', 'promptPdf', 'paperCode']) };
  if (paper.opensAt != null) paper.opensAt = examOpensAt(exam);
  if (paper.closesAt != null) paper.closesAt = examClosesAt(exam);
  for (const [field, fields] of Object.entries(questionFields)) {
    paper[field] = (exam[field] || []).map(question => {
      const projection = pick(question || {}, includeAnswers ? [...fields, 'correctAnswer', 'explanation', 'sampleAnswer'] : fields);
      return field === 'codeProblems' ? withPublicCodeClass(question, projection) : projection;
    });
  }
  return paper;
}

module.exports = { learnerMetadata, examPaper, isPublished, pick };
