import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import PaperRichHtml from './PaperRichHtml';
import { QuestionImageGallery } from './QuestionImages';

const sections = [
    ['requirements', 'Yêu cầu'],
    ['input', 'Yêu cầu đầu vào', 'inputDescription'],
    ['output', 'Yêu cầu đầu ra', 'outputDescription'],
    ['constraints', 'Ràng buộc', 'constraints'],
];

export default function CodeClassStatement({ problem, mediaScope, mediaId }) {
    const [showOriginal, setShowOriginal] = useState(false);
    const media = { mediaScope, mediaId };
    const rich = value => <PaperRichHtml {...media} className="codeclass-statement" html={sanitizeRichHtml(value)} />;
    const samples = problem.codeClass?.tests || [];
    return <div className="codeclass-statement-layout">
        <section className="codeclass-statement-part">
            <h3>Đề bài</h3>
            {rich(problem.questionText || problem.prompt || problem.description)}
            <QuestionImageGallery images={problem.questionImages || []} />
        </section>
        {sections.map(([key, heading, legacy]) => {
            const value = problem.statementSections?.[key];
            const plain = legacy && problem[legacy];
            if (!value && !plain) return null;
            return <section key={key} className="codeclass-statement-part" data-section={key}>
                <h3>{heading}</h3>
                {value ? rich(value) : <div className="codeclass-statement">{plain}</div>}
            </section>;
        })}
        {samples.length > 0 && <section className="codeclass-statement-part">
            <h3>Ví dụ</h3>
            <div className="codeclass-example-list">
                {samples.map(({ input, output, explanation }, index) => <div key={index} className="codeclass-example">
                    <dl>
                        <div><dt>Input mẫu {index + 1}</dt><dd><pre>{input || '(trống)'}</pre></dd></div>
                        <div><dt>Output mẫu {index + 1}</dt><dd><pre>{output || '(trống)'}</pre></dd></div>
                    </dl>
                    {explanation?.trim() && <div className="codeclass-example-explanation">
                        <strong>Giải thích</strong>
                        <p>{explanation}</p>
                    </div>}
                </div>)}
            </div>
        </section>}
        {problem.extraStatement && <section className="codeclass-statement-part">
            <h3>Nội dung bổ sung</h3>
            {problem.extraFormat === 'html' ? rich(problem.extraStatement)
                : problem.extraFormat === 'markdown'
                    ? <div className="codeclass-statement"><ReactMarkdown skipHtml>{problem.extraStatement}</ReactMarkdown></div>
                    : <div className="codeclass-statement">{problem.extraStatement}</div>}
        </section>}
        {problem.originalStatement && <details className="codeclass-original-statement" onToggle={event => setShowOriginal(event.currentTarget.open)}>
            <summary>Xem nguyên văn đề gốc</summary>
            {showOriginal && rich(problem.originalStatement)}
        </details>}
    </div>;
}
