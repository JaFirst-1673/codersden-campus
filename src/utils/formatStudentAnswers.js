import { formatParts } from '../services/proctoring/examFormats';
import { sanitizeRichHtml } from './sanitizeRichHtml';

function legacyText(value) {
    if (typeof value !== 'string') return '';
    if (!/<\/?[a-z][^>]*>/i.test(value)) return value;
    const template = document.createElement('template');
    template.innerHTML = sanitizeRichHtml(value);
    for (const element of template.content.querySelectorAll('br,p,div,li,tr')) element.after(document.createTextNode('\n'));
    return template.content.textContent;
}

const text = value => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const code = value => value && typeof value === 'object'
    ? Object.entries(value).filter(([, source]) => text(source)).map(([language, source]) => `${language}:\n${source}`).join('\n\n')
    : typeof value === 'string' && value.trim() ? value : '';

const selectedParts = task => formatParts(task.examFormat || task.assignmentFormat || 'essay');

export function supportsStudentAnswerCopy(task) {
    return selectedParts(task).some(part => part === 'essay' || part === 'code');
}

export function formatStudentAnswers(task, submission) {
    if (!submission || !supportsStudentAnswerCopy(task)) return '';
    const parts = selectedParts(task);
    const answers = submission.answers || { essayAnswers: [legacyText(submission.content)] };
    const entries = [];
    let questionNumber = parts.includes('mc') ? task.mcQuestions?.length || answers.mcAnswers?.length || 0 : 0;

    const addQuestions = (count, getAnswer) => {
        for (let index = 0; index < count; index += 1) {
            entries.push({ number: ++questionNumber, answer: getAnswer(index) });
        }
    };

    if (parts.includes('essay')) {
        addQuestions(task.essayQuestions?.length || answers.essayAnswers?.length || 0,
            index => text(answers.essayAnswers?.[index]));
    }
    if (parts.includes('code')) {
        const files = (answers.codeFiles || []).filter(file => text(file?.content))
            .map(file => `${text(file.fileName) || 'Tệp mã nguồn'}:\n${file.content}`).join('\n\n');
        const count = task.codeProblems?.length || answers.codeAnswers?.length || (files ? 1 : 0);
        addQuestions(count, index => [code(answers.codeAnswers?.[index]), index === 0 ? files : ''].filter(Boolean).join('\n\n'));
    }
    return entries.map(({ number, answer }) => {
        const label = `Câu ${number}:`;
        return answer.includes('\n') ? `${label}\n${answer}` : `${label} ${answer || '(Bỏ trống)'}`;
    }).join('\n\n');
}
