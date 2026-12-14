import React from 'react';
import { Button } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { workTime } from '../utils/learnerWorkStatus';
import PublishedRichText from './PublishedRichText';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });

export default function CodeAssignmentResult({
    submission, totalPoints, problems, activeProblem, autoPublished, expectsAutoGrade, autoGradeFailed, onReviewProblem, actions,
}) {
    const hasScore = submission?.grade != null;
    const submittedAt = workTime(submission?.submittedAt);
    const grading = submission && expectsAutoGrade && !autoGradeFailed && submission.codeAutoGrade?.state !== 'graded';
    const status = !submission ? 'Chưa có bài nộp'
        : autoGradeFailed && !hasScore ? 'Chưa thể chấm tự động'
        : !hasScore ? (grading ? 'Đang chấm tự động' : 'Chờ chấm')
        : autoPublished ? 'Điểm chấm tự động' : 'Điểm bài làm';
    const feedback = submission?.generalFeedback || submission?.teacherFeedback;
    const grades = submission?.itemizedGrades?.codeGrades || [];

    return <>
        <section className="code-result-overview" aria-labelledby="code-result-heading">
            <h2 id="code-result-heading">Kết quả chấm</h2>
            <div className="code-result-score" role="status">
                <span>{status}</span>
                {hasScore && <div><strong>{numberFormat.format(submission.grade)}</strong>
                    {totalPoints != null && <span> / {numberFormat.format(totalPoints)}</span>}
                </div>}
                {!hasScore && grading && <small>Kết quả sẽ tự cập nhật.</small>}
            </div>
            {submission && <dl className="code-result-meta">
                <div><dt>Lần nộp</dt><dd>{submission.attempt || 1}</dd></div>
                {Number.isFinite(submittedAt) && <div><dt>Đã nộp lúc</dt><dd>{dateFormat.format(submittedAt)}</dd></div>}
                <div><dt>Trạng thái</dt><dd className={submission.isLate ? 'code-result-late' : 'code-result-on-time'}>
                    {submission.isLate ? 'Nộp trễ' : 'Đúng hạn'}
                </dd></div>
            </dl>}
        </section>
        {submission && problems.length > 0 && <section className="code-result-breakdown" aria-labelledby="code-breakdown-heading">
            <h2 id="code-breakdown-heading">Điểm từng bài</h2>
            <table aria-labelledby="code-breakdown-heading">
                <thead><tr>
                    <th scope="col">Bài</th>
                    <th scope="col">Test đạt</th>
                    <th scope="col">Điểm</th>
                </tr></thead>
                <tbody>
                {problems.map((problem, index) => {
                    const grade = grades[index];
                    const hasTests = Number.isFinite(grade?.passed) && Number.isFinite(grade?.total);
                    const title = problem.title?.replace(/^bài \d+\s*[·:-]\s*/i, '') || `Bài ${index + 1}`;
                    return <tr key={problem.slug || index} data-active={activeProblem === index}>
                        <th scope="row" className="code-result-problem">
                            <Button type="text" className="code-result-review-link" aria-label={`Xem bài ${title}`}
                                aria-current={activeProblem === index ? 'true' : undefined} onClick={() => onReviewProblem(index)}>
                                {title}<RightOutlined aria-hidden="true" />
                            </Button>
                            {!hasTests && grade?.feedback && <small>
                                {new DOMParser().parseFromString(grade.feedback, 'text/html').body.textContent}
                            </small>}
                        </th>
                        <td className="code-result-tests">
                            {hasTests ? <span>{grade.passed}/{grade.total}<span className="code-result-visually-hidden"> testcase đạt</span></span> : '—'}
                        </td>
                        <td className="code-result-points">
                            {grade?.score == null ? 'Chưa chấm' : numberFormat.format(grade.score)}
                            {grade?.maxScore != null && <span> / {numberFormat.format(grade.maxScore)}</span>}
                        </td>
                    </tr>;
                })}
                </tbody>
            </table>
        </section>}
        {feedback && <section className="code-result-breakdown">
            <h2>Nhận xét của giáo viên</h2>
            <PublishedRichText value={feedback} />
        </section>}
        {actions && <div className="code-result-actions">{actions}</div>}
    </>;
}
