import React, { useEffect, useRef, useState } from 'react';
import { Select } from 'antd';
import { isContestCodeProblem } from '../utils/codeProblem';
import { selectExamVariant } from '../utils/examVariants';
import { ArrowLeftOutlined, CheckCircleOutlined, DownOutlined } from '@ant-design/icons';
import he from 'he';
import { ComponentBrand } from './BrandLogo';
import FullscreenPanel from './FullscreenPanel';
import PublishedRichText from './PublishedRichText';
import { QuestionImageGallery } from './QuestionImages';
import CodeClassStatement from './CodeClassStatement';
import ProtectedPdfViewer from './ProtectedPdf/ProtectedPdfViewer';
import { examClosesAt, examOpensAt } from '../utils/learnerWorkStatus';
import { formatParts } from '../services/proctoring/examFormats';
import './examPreview.css';

const options = ['A', 'B', 'C', 'D', 'E'];
const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

function ExamText({ value, plain = false }) {
    if (plain) return value ? <div className="published-rich-text published-rich-text--plain">{value}</div> : null;
    const normalized = typeof value === 'string' && /^\s*&lt;(?:p|div|ul|ol|h[1-6]|pre|table|blockquote)\b/i.test(value)
        ? he.decode(value)
        : value;
    return <PublishedRichText value={normalized} />;
}

export default function ExamPreview({ exam, onClose, learnerView = false }) {
    const [code, setCode] = useState(exam.paperCode || exam.paperVariants?.[0]?.code);
    if (exam.paperMode !== 'multiple') return <PaperPreview exam={exam} onClose={onClose} learnerView={learnerView} />;
    const options = exam.paperVariants.map(paper => ({ value: paper.code, label: `Mã ${paper.code}` }));
    return <PaperPreview key={code} exam={selectExamVariant(exam, code)} onClose={onClose} learnerView={learnerView} picker={options.length > 1 &&
        <Select aria-label="Mã đề xem trước" value={code} options={options} onChange={setCode} />} />;
}

function PaperPreview({ exam, onClose, picker, learnerView }) {
    const [showKey, setShowKey] = useState(!learnerView);
    const [showNavigation, setShowNavigation] = useState(false);
    const [currentQuestion, setCurrentQuestion] = useState(null);
    const back = useRef(null);
    const content = useRef(null);
    useEffect(() => {
        const previousFocus = document.activeElement;
        back.current?.focus({ preventScroll: true });
        return () => previousFocus?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        function closeOnEscape(event) {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            if (document.querySelector('.ant-image-preview-wrap:not([aria-hidden="true"])')) return;
            onClose?.();
        }
        document.addEventListener('keydown', closeOnEscape);
        return () => document.removeEventListener('keydown', closeOnEscape);
    }, [onClose]);

    let number = 0;
    const sections = [
        ['mc', 'Trắc nghiệm', exam.mcQuestions],
        ['essay', 'Tự luận', exam.essayQuestions],
        ['code', 'Lập trình', exam.codeProblems],
    ].filter(([, , questions]) => questions?.length).map(([id, label, questions]) => ({
        id, label, questions: questions.map(question => ({ question, number: ++number })),
    }));
    const hasPdf = exam.promptPdf?.status === 'ready' && exam.promptPdf.pages?.length > 0;
    const hasPaper = Boolean(exam.content || hasPdf);
    const parts = formatParts(exam.examFormat || '');
    const submissionMethods = [
        parts.includes('file_link') && 'liên kết',
        parts.includes('file_upload') && 'tệp tải lên',
    ].filter(Boolean);
    const external = submissionMethods.length > 0;
    const hasKey = sections.some(section => section.questions.some(({ question }) =>
        question.correctAnswer || question.explanation || question.sampleAnswer));
    const opens = examOpensAt(exam);
    const closes = examClosesAt(exam);

    function goTo(id, selected = null) {
        setCurrentQuestion(selected);
        setShowNavigation(false);
        requestAnimationFrame(() => {
            const target = content.current?.querySelector(`#${id}`);
            target?.focus({ preventScroll: true });
            target?.scrollIntoView?.({ block: 'start' });
        });
    }

    return <FullscreenPanel className="exam-preview" role="region" aria-label="Xem trước đề thi">
        <header className="exam-preview-header">
            <div className="exam-preview-header-inner">
                <button type="button" className="exam-preview-control" ref={back} onClick={onClose}><ArrowLeftOutlined /> Quay lại</button>
                <ComponentBrand />
                <div className="exam-preview-title">
                    <span>Xem trước đề thi{exam.paperCode ? ` · Mã ${exam.paperCode}` : ''}</span>
                    <h1>{exam.title || 'Đề thi'}</h1>
                </div>
                {picker}
                {!learnerView && hasKey && <button type="button" className="exam-preview-control exam-preview-key-toggle"
                    aria-pressed={showKey} onClick={() => setShowKey(value => !value)}>
                    {showKey ? 'Ẩn đáp án' : 'Hiện đáp án'}
                </button>}
            </div>
        </header>

        <div className="exam-preview-layout">
            {(hasPaper || sections.length > 0 || external) && <aside className="exam-preview-sidebar">
                <button type="button" className="exam-preview-control exam-preview-mobile-nav" aria-expanded={showNavigation}
                    aria-controls="exam-preview-navigation" onClick={() => setShowNavigation(value => !value)}>
                    Danh sách câu hỏi <DownOutlined />
                </button>
                <nav id="exam-preview-navigation" className="exam-preview-navigation" data-open={showNavigation} aria-label="Điều hướng đề thi">
                    {hasPaper && <button type="button" className="exam-preview-nav-label" onClick={() => goTo('preview-paper')}>Đề chung và tài liệu</button>}
                    {sections.map(section => <div className="exam-preview-nav-group" key={section.id}>
                        <button type="button" className="exam-preview-nav-label" onClick={() => goTo(`preview-${section.id}`)}>
                            {section.label} <span>{section.questions.length}</span>
                        </button>
                        <div className="exam-preview-numbers">
                            {section.questions.map(item => <button key={item.number} type="button"
                                aria-label={`Đến câu ${item.number}`} aria-current={currentQuestion === item.number ? 'location' : undefined}
                                onClick={() => goTo(`preview-question-${item.number}`, item.number)}>{item.number}</button>)}
                        </div>
                    </div>)}
                    {external && <button type="button" className="exam-preview-nav-label" onClick={() => goTo('preview-external')}>Link / Tệp đính kèm</button>}
                </nav>
            </aside>}

            <main className="exam-preview-content" ref={content}>
                <dl className="exam-preview-facts" aria-label="Thông tin bài thi">
                    <div><dt>Số câu</dt><dd>{number + Number(external)}</dd></div>
                    <div><dt>Thời lượng</dt><dd>{exam.durationMinutes == null ? '—' : `${exam.durationMinutes} phút`}</dd></div>
                    <div><dt>Tổng điểm</dt><dd>{exam.totalPoints ?? '—'}</dd></div>
                    <div><dt>Giờ mở đề</dt><dd>{Number.isFinite(opens) ? time.format(opens) : 'Chưa đặt'}</dd></div>
                    <div><dt>Hạn vào thi</dt><dd>{Number.isFinite(closes) ? time.format(closes) : 'Chưa đặt'}</dd></div>
                </dl>

                {hasPaper && <section className="exam-preview-paper" id="preview-paper" tabIndex={-1}>
                    <h2>Đề chung và tài liệu</h2>
                    <ExamText value={exam.content} />
                    {hasPdf && <ProtectedPdfViewer document={exam.promptPdf} />}
                </section>}

                {sections.map(section => <section className="exam-preview-section" id={`preview-${section.id}`}
                    key={section.id} tabIndex={-1}>
                    <h2>{section.label} <span>{section.questions.length} câu</span></h2>
                    {section.questions.map(({ question, number: questionNumber }) => <article
                        id={`preview-question-${questionNumber}`} className="exam-preview-question" key={questionNumber} tabIndex={-1}>
                        <h3>Câu {questionNumber}{section.id === 'code' && question.title ? ` · ${question.title}` : ''}</h3>
                        {section.id === 'code' && isContestCodeProblem(question)
                            ? <div className="codeclass-skin"><CodeClassStatement problem={question} mediaScope="exam" mediaId={exam.key || exam.id} /></div>
                            : <>
                                <ExamText value={question.questionText || question.prompt || question.description} plain={section.id === 'code' && !exam.paperCode} />
                                <QuestionImageGallery images={question.questionImages || []} />
                            </>}
                        {section.id === 'mc' && <ul className="exam-preview-options" aria-label={`Phương án câu ${questionNumber}`}>
                            {options.filter(option => question[`option${option}`] || question.optionImages?.[option]?.length).map(option => {
                                const correct = showKey && question.correctAnswer === option;
                                return <li key={option} data-correct={correct}>
                                    <span className="exam-preview-option-letter">{option}</span>
                                    <div className="exam-preview-option-body">
                                        <ExamText value={question[`option${option}`]} plain />
                                        <QuestionImageGallery images={question.optionImages?.[option] || []} />
                                        {correct && <span className="exam-preview-correct"><CheckCircleOutlined /> Đáp án đúng</span>}
                                    </div>
                                </li>;
                            })}
                        </ul>}
                        {showKey && (question.explanation || question.sampleAnswer) && <details className="exam-preview-explanation">
                            <summary>{section.id === 'mc' ? 'Giải thích' : 'Hướng dẫn chấm'}</summary>
                            <ExamText value={question.explanation || question.sampleAnswer} />
                        </details>}
                    </article>)}
                </section>)}
                {external && <section className="exam-preview-paper" id="preview-external" tabIndex={-1}>
                    <h2>Câu {number + 1} · Link / Tệp đính kèm</h2>
                    <p>Học sinh nộp bài bằng {submissionMethods.join(' hoặc ')}.</p>
                </section>}
                {!hasPaper && !sections.length && !external && <p className="exam-preview-paper">Đề thi chưa có nội dung.</p>}
            </main>
        </div>
    </FullscreenPanel>;
}
