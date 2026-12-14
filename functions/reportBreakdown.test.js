jest.mock('firebase-functions/v2/https', () => ({
  onCall: fn => fn, HttpsError: class extends Error { constructor(code) { super(code); this.code = code; } },
}));
jest.mock('./access', () => ({ requireAccount: jest.fn() }));
const { requireAccount } = require('./access');
const { gradedParts, readReportBreakdown } = require('./reportBreakdown');

test('returns feedback and itemized scores without sending the question paper or student answers', () => {
  const result = gradedParts({ mcQuestions: [{}], points_mc: 5, points_essay: 5,
    essayQuestions: [{points: 2}, {prompt: 'internal'}] }, {
    answers: ['private'], generalFeedback: 'Chú ý', itemizedGrades: { mcScore: 0, essayGrades: [
      {score: 0, feedback: 'Đọc lại đề', privateNote: 'internal'}, {score: 2, feedback: 'Tốt'}
    ] }
  });
  expect(result.parts.map(p=>[p.score,p.max])).toEqual([[0,5],[0,2],[2,3]]);
  expect(result.parts[1].feedback).toBe('Đọc lại đề');
  expect(JSON.stringify(result)).not.toMatch(/private|internal/);
});
test.each([['other',true],['student',false]])('rejects other students and unpublished reports', async (uid,isPublished) => {
  const db = {
    getAll: async () => [{data:()=>({buoi:12,classId:'class',periodicStudentReports:{student:{isPublished}}})}],
    doc: () => ({get:async()=>({data:()=>({studentIds:['student','other']})})}),
  };
  requireAccount.mockResolvedValue({db,uid,user:{role:'student'}});
  await expect(readReportBreakdown({data:{lessonId:'lesson',studentId:'student'}})).rejects.toMatchObject({code:'permission-denied'});
});
