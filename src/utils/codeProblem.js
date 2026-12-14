import { codeClassSuite } from '../services/codeClass/judge';

export const CODE_LANGUAGES = [
    { value: 'python', label: 'Python 3' },
    { value: 'cpp', label: 'C++17' },
];

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function createCodeProblemSlug(title) {
    const prefix = String(title || '').toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64).replace(/-+$/, '');
    return `${prefix || 'bai-lap-trinh'}-${crypto.randomUUID()}`;
}

function withoutUndefined(value) {
    if (Array.isArray(value)) return value.map(withoutUndefined);
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, withoutUndefined(item)]));
}

export function prepareCodeProblems(problems = [], { copy = false, seen = new Set() } = {}) {
    return problems.map(problem => {
        const slug = !copy && typeof problem.slug === 'string' && slugPattern.test(problem.slug)
            && !seen.has(problem.slug) ? problem.slug : createCodeProblemSlug(problem.title);
        seen.add(slug);
        const { inputDescription, outputDescription, constraints, statementSections: sections, ...content } = problem;
        const statementSections = Object.fromEntries(Object.entries(sections || {})
            .filter(([, value]) => typeof value === 'string' && value.trim()));
        for (const [key, text] of Object.entries({ input: inputDescription, output: outputDescription, constraints })) {
            if (typeof text === 'string' && text && statementSections[key] === undefined) {
                statementSections[key] = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');
            }
        }
        return withoutUndefined({ ...content, slug, ...(Object.keys(statementSections).length ? { statementSections } : {}) });
    });
}

export function validateCodeProblems(problems) {
    for (const [index, problem] of problems.entries()) {
        const editableTests = problem.testCases?.filter(test => !test.inputGzip);
        if (editableTests?.length) {
            try {
                codeClassSuite({ time: problem.codeClass?.time, tests: editableTests });
            } catch (error) {
                throw new Error(`Bài lập trình ${index + 1}, testcase riêng: ${error.message}`);
            }
        }
        if (problem.published === false) {
            throw new Error(`Bài lập trình ${index + 1} đang ở trạng thái nháp. Hãy bật phát hành trước khi giao đề.`);
        }
    }
}

export function codeProblemLanguages(problem) {
    const selected = CODE_LANGUAGES.filter(({ value }) => problem.languages?.includes(value));
    return selected.length ? selected : CODE_LANGUAGES;
}

export function codeProblemStarter(problem) {
    const language = codeProblemLanguages(problem)[0].value;
    const starter = problem.starterCodes?.[language] ?? (language === 'python' ? problem.starterCode : undefined);
    return typeof starter === 'string' && starter.length ? { [language]: starter } : undefined;
}

export function isContestCodeProblem(problem) {
    return Boolean(problem?.codeClass || problem?.contestProblem || problem?.practiceTestCount);
}

export function codeProblemRouteKey(problem, index) {
    return problem.slug || `bai-${index + 1}`;
}

export function codeProblemPointLimits(work) {
    const problems = work.codeProblems || [];
    if (!problems.length) return [];
    const cents = Math.max(0, Math.round(100 * Number(
        (work.assignmentFormat || work.examFormat) === 'code' ? work.totalPoints ?? 10 : work.points_code || 0
    )));
    const explicit = problems.map(problem => Math.round(100 * Number(problem.points || 0)));
    if (explicit.every(value => value > 0) && explicit.reduce((sum, value) => sum + value, 0) === cents) {
        return explicit.map(value => value / 100);
    }
    return problems.map((_, index) => (
        Math.round(cents * (index + 1) / problems.length) - Math.round(cents * index / problems.length)
    ) / 100);
}

// Keep the per-question wire format so existing paper readers and judges enforce the same lock.
export function paperLanguage(problems = []) {
    const first = problems?.[0]?.languages?.[0];
    return CODE_LANGUAGES.some(option => option.value === first) &&
        problems.every(p => p.languages?.length === 1 && p.languages[0] === first) ? first : undefined;
}

export function lockCodePaper(problems, language, options) {
    if (!CODE_LANGUAGES.some(option => option.value === language)) {
        throw new Error('Chọn ngôn ngữ lập trình cho toàn bộ đề.');
    }
    if (!problems?.length) throw new Error('Thêm ít nhất một bài lập trình.');
    return prepareCodeProblems(problems, options).map(p => ({
        ...p, contestProblem: true, languages: [language],
    }));
}

export function submittedSource(problem, value, historical = false) {
    const locked = paperLanguage([problem || {}]);
    const available = CODE_LANGUAGES.map(option => option.value).filter(key => typeof value?.[key] === 'string' && value[key].trim());
    // An older submission may predate the teacher's language change.
    const key = (historical && available.length === 1 ? available[0] : locked) ||
        (available.length === 1 ? available[0] : undefined);
    if (typeof value === 'string') return { language: key || 'python', code: value };
    return { language: key, code: key ? value?.[key] ?? '' : '' };
}

export function submissionCodeText(problems, answers) {
    const parts = Object.entries(answers?.codeAnswers || {}).map(([index, answer]) => {
        const { language, code } = submittedSource(problems?.[index], answer, true);
        if (typeof code === 'string' && code.trim()) return 'Bài ' + (Number(index)+1) + ' · ' +
            (language === 'cpp' ? 'main.cpp' : 'main.py') + '\n' + code;
        if (answer && typeof answer === 'object') return Object.entries(answer)
            .filter(([, text]) => typeof text === 'string' && text.trim()).map(([key,text]) => key + '\n' + text).join('\n');
        return '';
    }).filter(Boolean);
    const files = (answers?.codeFiles || []).filter(f => f?.content?.trim()).map(f => f.fileName + '\n' + f.content);
    return [...parts, ...files].join('\n---\n');
}
