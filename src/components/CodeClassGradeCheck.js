import { lazyWithRetry as lazy } from '../utils/loadChunk';
import React, { Suspense } from 'react';

const CodeClassEditor = lazy(() => import('./CodeClassEditor'));

export default function CodeClassGradeCheck({ problem, answer, children = null, maxPoints, onGrade }) {
    if (!(problem?.codeClass || problem?.contestProblem) || !(answer?.python || answer?.cpp || typeof answer === 'string')) return children;
    const hasPrivateBrowserSuite = problem.testCases?.length && problem.testCases.every(test => !test.inputGzip);
    const suite = hasPrivateBrowserSuite ? { time: problem.codeClass?.time ?? 2, tests: problem.testCases } : problem.codeClass;
    return <Suspense fallback={<p role="status">Đang mở trình kiểm tra mã…</p>}>
        <CodeClassEditor suite={suite} problem={problem} value={answer} readOnly onTestScore={onGrade && Number.isFinite(maxPoints) && (hasPrivateBrowserSuite || !problem.testCases?.length) ? result => onGrade({
            score: Math.round(100 * maxPoints * result.passed / result.total) / 100,
            feedback: `${result.passed}/${result.total} testcase đạt.`,
        }) : undefined} title={hasPrivateBrowserSuite ? 'Mã nguồn và testcase riêng' : 'Mã nguồn và testcase mẫu'} />
    </Suspense>;
}
