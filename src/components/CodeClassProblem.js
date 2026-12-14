import React from 'react';
import { FieldTimeOutlined, FileTextOutlined } from '@ant-design/icons';
import { Alert } from 'antd';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import PaperRichHtml from './PaperRichHtml';
import CodeClassStatement from './CodeClassStatement';
import '../styles/codeClass.css';

export default function CodeClassProblem({ problem, label, notice, mediaScope, mediaId, showSolution, children }) {
    const time = problem.codeClass?.time ?? 2;
    const metadata = [problem.difficulty, problem.category, ...(Array.isArray(problem.tags) ? problem.tags : [])].filter(Boolean);
    const media = { mediaScope, mediaId };
    const title = problem.title || label;
    return <section className="learner-question codeclass-question">
        {notice && <Alert type="info" showIcon message={notice.excluded ? 'Câu này không tính điểm' : 'Đính chính của giám thị'} description={notice.text} />}
        <div id={problem.slug ? `code-${problem.slug}` : undefined} className="codeclass-workspace codeclass-skin">
            <div className="codeclass-workspace-grid">
                <section className="codeclass-problem-pane">
                    <div className="codeclass-pane-title"><FileTextOutlined aria-hidden="true" /> Đề bài</div>
                    <div className="codeclass-reading">
                        {problem.title && problem.title !== label && !problem.title.startsWith(label) && !/^bài \d/i.test(problem.title)
                            && <span className="codeclass-question-index">{label}</span>}
                        <h2 tabIndex={-1}>{title}</h2>
                        <div className="codeclass-problem-meta">
                            <span><FieldTimeOutlined aria-hidden="true" /> {time} giây/test</span>
                            {metadata.map((item, index) => <span key={index}>{item}</span>)}
                        </div>
                        <CodeClassStatement problem={problem} {...media} />
                        {(problem.source || problem.sourceDetails) && <div className="codeclass-statement-part">
                            <h3>Nguồn</h3><div className="codeclass-statement">{[problem.source, problem.sourceDetails].filter(Boolean).join(' · ')}</div>
                        </div>}
                        {showSolution && problem.explanation && <details className="codeclass-samples">
                            <summary>Giải pháp</summary><PaperRichHtml {...media} className="codeclass-statement" html={sanitizeRichHtml(problem.explanation)} />
                        </details>}
                    </div>
                </section>
                <div className="codeclass-submission-pane">{children}</div>
            </div>
        </div>
    </section>;
}
