import { getMarkup } from '../testUtils/markup';
import { fireEvent, render, screen, within } from '@testing-library/react';
import ExamPreview from './ExamPreview';

jest.mock('react-markdown', () => ({ __esModule: true, default: ({ children }) => children }));
jest.mock('../services/firebase/paperMedia', () => ({ isProtectedPaperMedia: () => false }));
jest.mock('./QuestionImages', () => ({
    QuestionImageGallery: ({ images }) => images.length ? <span>{images[0].alt}</span> : null,
}));
jest.mock('./ProtectedPdf/ProtectedPdfViewer', () => () => <span>Tài liệu PDF</span>);

test('renders rich explanations from older exams and hides answer keys on request', () => {
    render(<ExamPreview exam={{
        title: 'Kiểm tra lần 1',
        examFormat: 'mc_essay_code_file_link',
        promptPdf: { status: 'ready', pages: [{}] },
        mcQuestions: [{
            questionText: '<p>Đề <strong>trắc nghiệm</strong></p>',
            optionA: 'Dùng <label>',
            optionImages: { B: [{ alt: 'Ảnh làm phương án B' }] },
            correctAnswer: 'A',
            explanation: '&lt;p&gt;Gi&amp;#7843;i th&amp;iacute;ch &lt;em&gt;tiếng Việt&lt;/em&gt;&lt;/p&gt;',
        }],
        essayQuestions: [{ prompt: 'Nội dung tự luận' }],
        codeProblems: [{ description: 'Nội dung lập trình' }],
    }} />);

    const question = within(getMarkup(document, '#preview-question-1'));
    expect(question.getByText('trắc nghiệm').tagName).toBe('STRONG');
    expect(question.getByText('Ảnh làm phương án B')).toBeInTheDocument();
    expect(question.getByText('Đáp án đúng')).toBeVisible();
    expect(question.getByText('tiếng Việt')).not.toBeVisible();
    fireEvent.click(question.getByText('Giải thích', { selector: 'summary' }));
    expect(question.getByText('Giải thích', { selector: 'p' })).toHaveTextContent('Giải thích tiếng Việt');
    expect(question.getByText('tiếng Việt').tagName).toBe('EM');

    fireEvent.click(screen.getByRole('button', { name: 'Ẩn đáp án' }));
    expect(question.queryByText('Đáp án đúng')).not.toBeInTheDocument();
    expect(question.queryByText('tiếng Việt')).not.toBeInTheDocument();
    expect(question.getByText('Dùng <label>')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Câu 2' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Câu 3' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Câu 4 · Link / Tệp đính kèm' })).toBeInTheDocument();
    expect(screen.getByText('Tài liệu PDF')).toBeInTheDocument();
});

test('shows the structured statement and each public sample in exam preview', () => {
    render(<ExamPreview exam={{ title: 'Đề lập trình', examFormat: 'code', codeProblems: [{
        contestProblem: true, description: '<p>Cho hai số.</p>',
        statementSections: { requirements: '<p>Tính tổng.</p>', input: '<p>Hai số.</p>', output: '<p>Một số.</p>' },
        codeClass: { tests: [{ input: '1 2', output: '3' }, { input: '4 5', output: '9' }] },
    }] }} />);
    expect(screen.getByRole('heading', { name: 'Yêu cầu đầu vào' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Yêu cầu đầu ra' })).toBeVisible();
    expect(screen.getByText('Output mẫu 2')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Ràng buộc' })).not.toBeInTheDocument();
});
