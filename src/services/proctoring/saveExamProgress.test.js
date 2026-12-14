import { saveExamProgress, examAnswerSnapshot } from './saveExamProgress';
import { runTransaction, doc } from 'firebase/firestore';
jest.mock('firebase/firestore', () => ({ doc: jest.fn(() => 'result'), runTransaction: jest.fn() }));
test('saves current answers and receipt together only while the attempt is active', async () => {
    doc.mockReturnValue('result');
    const tx = { get: jest.fn().mockResolvedValue({ data: () => ({ status: 'in_progress' }) }), set: jest.fn() };
    runTransaction.mockImplementation((_, callback) => callback(tx));
    await saveExamProgress({}, 'exam', 'student', { mcAnswers: ['B'] }, 'check');
    expect(tx.set).toHaveBeenCalledWith('result', expect.objectContaining({ answers: { mcAnswers: ['B'] }, saveCheckReceipts: { check: true } }), { merge: true });
    tx.set.mockClear();
    tx.get.mockResolvedValue({ data: () => ({ status: 'completed' }) });
    await expect(saveExamProgress({}, 'exam', 'student', { mcAnswers: ['C'] }, 'check2')).rejects.toThrow('Không ghi đè');
    expect(tx.set).not.toHaveBeenCalled();
});

test('sparse answers are saved at original indices using null for unanswered questions', () => {
    const raw = { mcAnswers: [] }; raw.mcAnswers[2] = 'B';
    expect(examAnswerSnapshot({ mcQuestions: [{}, {}, {}], essayQuestions: [{}] }, raw)).toEqual({ mcAnswers: [null, null, 'B'], essayAnswers: [null], codeAnswers: [], fileLinkAnswer: null });
});

test('pending approval cannot be overwritten by late autosave', async () => {
    const tx = {get:jest.fn().mockResolvedValue({data:() => ({status:'in_progress',submissionState:'pending'})}),set:jest.fn()};
    runTransaction.mockImplementation((_,callback) => callback(tx));
    await expect(saveExamProgress({},'exam','student',{essayAnswers:['late edit']})).rejects.toThrow('Không ghi đè');
    expect(tx.set).not.toHaveBeenCalled();
});

test('attachment answers trim pasted links and ignore whitespace', () => {
    expect(examAnswerSnapshot({}, { fileLinkAnswer: '  \t ' }).fileLinkAnswer).toBeNull();
    expect(examAnswerSnapshot({}, { fileLinkAnswer: ' https://example.org/work ' }).fileLinkAnswer).toBe('https://example.org/work');
});
