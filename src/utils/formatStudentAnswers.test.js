import { formatStudentAnswers, supportsStudentAnswerCopy } from './formatStudentAnswers';

test('copies essay and code answers with original question numbers and skips other formats', () => {
    const exam = { examFormat: 'mc_essay_code_file_link', mcQuestions: [{}, {}], essayQuestions: [{}], codeProblems: [{}] };
    const submission = { answers: {
        mcAnswers: ['B'], essayAnswers: ['Dòng đầu\nDòng sau'],
        codeAnswers: [{ python: 'if True:\n    print(1)' }],
        fileLinkAnswer: 'https://example.com/bai-lam',
    } };
    expect(formatStudentAnswers(exam, submission)).toBe([
        'Câu 3:\nDòng đầu\nDòng sau',
        'Câu 4:\npython:\nif True:\n    print(1)',
    ].join('\n\n'));
});

test('copies legacy rich text and programming files without attachment URLs', () => {
    expect(formatStudentAnswers({ assignmentFormat: 'essay' }, { content: '<p>Ý <b>một</b></p><p>Ý hai</p>' }))
        .toBe('Câu 1:\nÝ một\nÝ hai');
    expect(formatStudentAnswers({ assignmentFormat: 'code_file_upload' }, { answers: {
        codeFiles: [{ fileName: 'main.py', content: 'print("Chào")' }],
        fileUploadAnswer: { url: 'https://example.com/bai.zip' },
    } })).toBe('Câu 1:\nmain.py:\nprint("Chào")');
});

test.each(['mc', 'hkico', 'file_link', 'file_upload'])('hides the copy action for %s-only work', assignmentFormat => {
    const task = { assignmentFormat };
    expect(supportsStudentAnswerCopy(task)).toBe(false);
    expect(formatStudentAnswers(task, { answers: { mcAnswers: ['A'], fileLinkAnswer: 'https://example.com' } })).toBe('');
});
