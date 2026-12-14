import { getMarkup } from '../testUtils/markup';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { doc, getDoc, onSnapshot, setDoc, runTransaction } from 'firebase/firestore';
import ExamGradingModal from './ExamGradingModal';
import SubmissionGradingModal from './SubmissionGradingModal';
import { gradeExamResult, subscribeToExamResults } from '../services/firebase/examService';
import { callClaude } from '../utils/aiProvider';

// Full Ant Design workflows can exceed the default 5 s on a busy build host.
jest.setTimeout(15000);

jest.mock('firebase/firestore', () => ({
    collection: jest.fn(), doc: jest.fn(), getDoc: jest.fn(), onSnapshot: jest.fn(),
    query: jest.fn(), setDoc: jest.fn(), runTransaction: jest.fn(), where: jest.fn(),
}));
jest.mock('../firebaseConfig', () => ({ db: {}, auth: { currentUser: { uid: 'teacher' } } }));
jest.mock('../services/firebase/examService', () => ({ gradeExamResult: jest.fn(), subscribeToExamResults: jest.fn() }));
jest.mock('./RichTextEditor', () => ({ value, onChange }) =>
    <textarea aria-label="Nhận xét chung" value={value || ''} onChange={event => onChange(event.target.value)} />);
jest.mock('./ProtectedPdf/ProtectedPdfViewer', () => () => null);
jest.mock('./QuestionImages', () => ({ QuestionImageGallery: () => null }));
jest.mock('./ExamReportShare', () => () => null);
jest.mock('../utils/aiProvider', () => ({ callClaude: jest.fn() }));

const names = ['An', 'Bình', 'Chi', 'Dung'];
const allUsers = names.map((displayName, index) => ({ key: String(index), displayName }));
const allClasses = [{ key: 'class', studentIds: allUsers.map(user => user.key) }];
const common = { key: 'task', title: 'Kiểm tra dữ liệu', classId: 'class', totalPoints: 10,
    essayQuestions: [{ prompt: '<p>Đề tự luận đầy đủ</p>' }] };
const old = { status: 'graded', isPublished: true, score: 8, grade: 8, itemizedGrades: { essayGrades: [{ score: 8 }] } };
const records = [
    { key: 'answer-an', studentId: '0', status: 'completed', answers: { essayAnswers: ['Bài của An'] } },
    { key: 'answer-binh', studentId: '1', ...old },
    { key: 'answer-dung', studentId: '3', status: 'completed', answers: { essayAnswers: ['Bài của Dung'] } },
];

beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    window.matchMedia = jest.fn().mockImplementation(() => ({
        matches: false, addListener: jest.fn(), removeListener: jest.fn(),
        addEventListener: jest.fn(), removeEventListener: jest.fn(),
    }));
    doc.mockImplementation((...parts) => parts.slice(1).join('/'));
    gradeExamResult.mockResolvedValue();
    setDoc.mockResolvedValue();
    runTransaction.mockImplementation(async (_, operation) => {
        let update;
        await operation({
            get: async path => ({ data: () => records.find(record => path === `submissions/${record.key}`) }),
            update: (path, patch) => { update = [path, patch, { merge: true }]; },
        });
        if (update) await setDoc(...update);
    });
});

test('assignment retains the grade draft and advances only after a successful publish', async () => {
    onSnapshot.mockImplementation((_, callback) => {
        callback({ docs: records.map(record => ({ id: record.key, data: () => record })) });
        return () => {};
    });
    render(<SubmissionGradingModal open assignment={{ ...common, assignmentFormat: 'essay' }} allUsers={allUsers} allClasses={allClasses} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở bài của An' }));
    expect(screen.getByText('Bài của An')).toBeVisible();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 1' }), { target: { value: '7.5' } });
    await waitFor(() => expect(screen.getByLabelText('Tổng điểm tạm tính')).toHaveTextContent('7,5 / 10'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu nháp' }));
    expect(screen.getByRole('heading', { name: 'An' })).toBeVisible();
    expect(setDoc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Danh sách' }));
    expect(screen.getByRole('button', { name: 'Mở bài của An' })).toHaveTextContent('Tiếp tục');
    fireEvent.click(screen.getByRole('button', { name: 'Mở bài của An' }));
    expect(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 1' })).toHaveValue('7.5');

    setDoc.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Công bố và chấm tiếp' }));
    await waitFor(() => expect(setDoc).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('heading', { name: 'An' })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Công bố và chấm tiếp' })).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: 'Công bố và chấm tiếp' }));
    await screen.findByRole('heading', { name: 'Dung' });
    expect(setDoc).toHaveBeenLastCalledWith('submissions/answer-an', expect.objectContaining({ grade: 7.5 }), { merge: true });
    expect(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 1' })).toHaveValue('');
});

test('exam shows all choices and advances to an eligible student after confirmation', async () => {
    const exam = { ...common, examFormat: 'mc_essay', points_mc: 2, points_essay: 8,
        mcQuestions: [{ questionText: 'Kiểu dữ liệu nào?', optionA: 'Số', optionB: 'Chuỗi', optionC: 'Ngày', optionD: 'Boolean', correctAnswer: 'A' }] };
    onSnapshot.mockImplementation((_, callback) => {
        callback({ data: () => exam });
        return () => {};
    });
    getDoc.mockResolvedValue({ data: () => exam });
    subscribeToExamResults.mockImplementation((_, callback) => {
        callback(records.map(record => ({ ...record, answers: { ...record.answers, mcAnswers: ['A'] } })));
        return () => {};
    });
    render(<ExamGradingModal open exam={exam} allUsers={allUsers} allClasses={allClasses} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Mở bài của An' }));
    expect(screen.queryByRole('button', { name: 'Mở bài của Chi' })).not.toBeInTheDocument();
    expect(screen.getByText('Kiểu dữ liệu nào?')).not.toBeVisible();
    expect(screen.getByText('Đề tự luận đầy đủ')).toBeVisible();
    fireEvent.click(screen.getByText('Trắc nghiệm', { selector: 'summary > span' }));
    expect(screen.getByText('Kiểu dữ liệu nào?')).toBeVisible();
    expect(screen.getByText('Chuỗi')).toBeVisible();
    expect(screen.getByText('Boolean')).toBeVisible();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 1' }), { target: { value: '6' } });
    await waitFor(() => expect(screen.getByLabelText('Tổng điểm tạm tính')).toHaveTextContent('8 / 10'));
    fireEvent.click(screen.getByRole('button', { name: 'Công bố và chấm tiếp' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Công bố', exact: true }));
    await screen.findByRole('heading', { name: 'Dung' });
    expect(gradeExamResult).toHaveBeenCalledWith('answer-an', expect.objectContaining({ score: 8, isPublished: true }));
});

test('AI checks the selected paper and fills only the selected essay after teacher approval', async () => {
    const exam = { ...common, examFormat: 'essay', totalPoints: 3, paperMode: 'multiple',
        paperVariants: [
            { code: 'A', essayQuestions: [{ prompt: 'Đề A' }] },
            { code: 'B', essayQuestions: [
                { prompt: '<p>(1,0 điểm). Đề B câu một</p>', explanation: '<p>Hướng dẫn chấm mã B</p>' },
                { prompt: '<p>Đề B câu hai</p>' },
            ] },
        ] };
    onSnapshot.mockImplementation((_, callback) => { callback({ data: () => exam }); return () => {}; });
    subscribeToExamResults.mockImplementation((_, callback) => {
        callback([{ ...records[0], paperCode: 'B', answers: { essayAnswers: ['Bài của An', 'Đáp án còn lại'] } }]);
        return () => {};
    });
    callClaude.mockResolvedValueOnce('{"score":2,"feedback":"Vượt thang điểm"}')
        .mockResolvedValueOnce('{"score":0.75,"feedback":"Giải thích đúng, cần thêm ví dụ."}');

    render(<ExamGradingModal open embedded initialStudentId="0" exam={exam} allUsers={allUsers} allClasses={allClasses} />);
    const score = await screen.findByRole('spinbutton', { name: 'Điểm câu tự luận 1' });
    fireEvent.click(screen.getByRole('button', { name: 'AI gợi ý chấm câu 1' }));
    fireEvent.change(screen.getByLabelText('Bài làm gửi cho AI'), { target: { value: 'Nội dung đã ẩn tên' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi và tạo gợi ý' }));
    await screen.findByText(/vượt thang điểm/);
    expect(score).toHaveValue('');
    expect(callClaude.mock.calls[0][0]).toContain('Hướng dẫn chấm mã B');
    expect(callClaude.mock.calls[0][0]).toContain('Nội dung đã ẩn tên');
    expect(callClaude.mock.calls[0][0]).not.toMatch(/Đề A|Bài của An|Đáp án còn lại/);

    fireEvent.click(screen.getByRole('button', { name: 'Tạo lại gợi ý' }));
    await screen.findByText('Điểm đề xuất 0,75 / 1');
    expect(score).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'Điền điểm và nhận xét' }));
    await waitFor(() => expect(score).toHaveValue('0.75'));
    expect(screen.getByDisplayValue('Giải thích đúng, cần thêm ví dụ.')).toBeVisible();
    expect(gradeExamResult).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Câu sau' }));
    expect(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 2' })).toHaveValue('');
});

test('a graded multiple-choice assignment opens in the main question pane', async () => {
    const assignment = { ...common, assignmentFormat: 'mc', essayQuestions: [],
        mcQuestions: [
            { questionText: 'Đề trắc nghiệm thứ nhất', optionA: 'Số', correctAnswer: 'A' },
            { questionText: 'Đề trắc nghiệm thứ hai', optionA: 'Ngày', correctAnswer: 'A' },
        ] };
    const submission = { ...records[1], answers: { mcAnswers: ['A', ''] } };
    onSnapshot.mockImplementation((_, callback) => {
        callback({ docs: [{ id: submission.key, data: () => submission }] });
        return () => {};
    });
    render(<SubmissionGradingModal open embedded initialStudentId="1" studentIds={['1']}
        assignment={assignment} allUsers={allUsers} allClasses={allClasses} />);
    await screen.findByRole('heading', { name: 'Bình' });
    const firstQuestion = screen.getByText('Đề trắc nghiệm thứ nhất');
    expect(firstQuestion).toBeVisible();
    expect(getMarkup(document, '.individual-grading-content')).toContainElement(firstQuestion);
    expect(screen.getByText('Đề trắc nghiệm thứ hai')).not.toBeVisible();
    expect(screen.queryByText('Tiến độ chấm')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Câu sau' }));
    expect(screen.getByText('Đề trắc nghiệm thứ hai')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Nhận xét chung' }));
    expect(screen.getByRole('textbox', { name: 'Nhận xét chung' })).toBeVisible();
});

test.each(['assignment', 'exam'])('opens the selected %s submission inside its scoreboard and returns after the last grade', async type => {
    const isExam = type === 'exam';
    const onCancel = jest.fn();
    const task = { ...common, assignmentFormat: 'essay', examFormat: 'essay', points_essay: 10 };
    onSnapshot.mockImplementation((_, callback) => {
        callback({
            data: () => task,
            docs: records.map(record => ({ id: record.key, data: () => record })),
        });
        return () => {};
    });
    getDoc.mockResolvedValue({ data: () => task });
    subscribeToExamResults.mockImplementation((_, callback) => {
        callback(records);
        return () => {};
    });
    const Grader = isExam ? ExamGradingModal : SubmissionGradingModal;
    render(<Grader open embedded initialStudentId="3" studentIds={['3']} allUsers={allUsers} allClasses={allClasses}
        {...{ [type]: task }} onCancel={onCancel} />);

    expect(await screen.findByRole('heading', { name: 'Dung' })).toBeVisible();
    expect(screen.getByText('Bài của Dung')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Danh sách bài nộp' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bảng điểm' })).toBeVisible();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 1' }), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Công bố và chấm tiếp' }));
    if (isExam) fireEvent.click(await screen.findByRole('button', { name: 'Công bố', exact: true }));

    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('heading', { name: 'An' })).not.toBeInTheDocument();
});


test('a graded section opens from the question navigator and keeps the saved grade', async () => {
    onSnapshot.mockImplementation((_, callback) => {
        callback({ docs: records.map(record => ({ id: record.key, data: () => record })) });
        return () => {};
    });
    render(<SubmissionGradingModal open embedded initialStudentId="1" studentIds={['1']}
        assignment={{ ...common, assignmentFormat: 'essay' }} allUsers={allUsers} allClasses={allClasses} />);
    await screen.findByRole('heading', { name: 'Bình' });
    expect(screen.getByText('8 điểm đã chấm')).toBeVisible();
    expect(screen.getByText('Đề tự luận đầy đủ')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Tự luận, câu 1' }));
    expect(await screen.findByRole('spinbutton', { name: 'Điểm câu tự luận 1' })).toHaveValue('8');
});

test('one-question view preserves grades when switching question and opening feedback', async () => {
    onSnapshot.mockImplementation((_, callback) => {
        callback({ docs: records.map(record => ({ id: record.key, data: () => record })) });
        return () => {};
    });
    const assignment = { ...common, assignmentFormat: 'essay',
        essayQuestions: [...common.essayQuestions, { prompt: '<p>Đề thứ hai</p>' }] };
    render(<SubmissionGradingModal open embedded initialStudentId="0" studentIds={['0']} assignment={assignment}
        allUsers={allUsers} allClasses={allClasses} onCancel={jest.fn()} />);
    const score = await screen.findByRole('spinbutton', { name: 'Điểm câu tự luận 1' });
    expect(screen.queryByRole('spinbutton', { name: 'Điểm câu tự luận 2' })).not.toBeInTheDocument();
    fireEvent.change(score, { target: { value: '4' } });
    await waitFor(() => expect(screen.getByText('1/2 mục đã nhập điểm')).toBeVisible());
    expect(score).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Câu sau' }));
    expect(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 2' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Nhận xét chung' }));
    expect(screen.getByRole('textbox', { name: 'Nhận xét chung' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Toàn bài' }));
    expect(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 1' })).toHaveValue('4');
    expect(screen.getByRole('spinbutton', { name: 'Điểm câu tự luận 2' })).toBeVisible();
});

test.each(['assignment', 'exam'])('copies every %s answer from one-question mode', async type => {
    const writeText = jest.fn().mockResolvedValue();
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
        const task = { ...common, assignmentFormat: 'essay', examFormat: 'essay', points_essay: 10,
            essayQuestions: [...common.essayQuestions, { prompt: 'Đề thứ hai' }, { prompt: 'Đề thứ ba' }] };
        const result = { ...records[0], answers: { essayAnswers: ['Ý đầu', '', 'Ý cuối'] } };
        onSnapshot.mockImplementation((_, callback) => {
            callback({ data: () => task, docs: [{ id: result.key, data: () => result }] });
            return () => {};
        });
        subscribeToExamResults.mockImplementation((_, callback) => { callback([result]); return () => {}; });
        const Grader = type === 'exam' ? ExamGradingModal : SubmissionGradingModal;
        render(<Grader open embedded initialStudentId="0" studentIds={['0']} allUsers={allUsers} allClasses={allClasses}
            {...{ [type]: task }} onCancel={jest.fn()} />);
        expect(await screen.findByRole('spinbutton', { name: 'Điểm câu tự luận 1' })).toBeVisible();
        expect(screen.queryByRole('spinbutton', { name: 'Điểm câu tự luận 3' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Sao chép câu trả lời' }));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith('Câu 1: Ý đầu\n\nCâu 2: (Bỏ trống)\n\nCâu 3: Ý cuối'));
    } finally {
        if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
        else delete navigator.clipboard;
    }
});
