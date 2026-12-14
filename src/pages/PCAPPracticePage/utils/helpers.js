/**
 * helpers.js
 * Utility functions for PCAPPracticePage
 */

// Shuffle array
export const shuffle = arr => [...arr].sort(() => Math.random() - 0.5);

// Shuffle question options (for mini tests)
export const shuffleQuestionOptions = (q) => {
    const letters = ['A', 'B', 'C', 'D', 'E'];
    const original = letters.map(k => ({ key: k, val: q[`option${k}`] })).filter(o => o.val);
    const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
    const shuffled = shuffle(original);
    const newQ = { ...q };
    letters.forEach(k => { delete newQ[`option${k}`]; });
    const newCorrectKeys = [];
    shuffled.forEach((opt, i) => {
        const newKey = letters[i];
        newQ[`option${newKey}`] = opt.val;
        if (correctSet.has(opt.key)) newCorrectKeys.push(newKey);
    });
    newQ.correctAnswer = newCorrectKeys.join(',');
    return newQ;
};

// Strip undefined values recursively
export const stripUndefinedDeep = (val) => {
    if (Array.isArray(val)) return val.map(stripUndefinedDeep);
    if (val && typeof val === 'object' && !(val instanceof Date)) {
        const out = {};
        Object.entries(val).forEach(([k, v]) => { if (v !== undefined) out[k] = stripUndefinedDeep(v); });
        return out;
    }
    return val;
};

// Format time (seconds to mm:ss)
export const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

// Calculate score from answers
export const calculateScore = (questions, answers) => {
    let correct = 0;
    questions.forEach(q => {
        const userAnswer = answers[q.key];
        const correctSet = new Set(String(q.correctAnswer || '').split(',').map(s => s.trim()).filter(Boolean));
        if (userAnswer && correctSet.has(String(userAnswer).trim())) {
            correct++;
        }
    });
    const total = questions.length;
    return {
        correct,
        total,
        percent: total > 0 ? Math.round((correct / total) * 100) : 0,
    };
};

// Check if answer is correct
export const isAnswerCorrect = (question, userAnswer) => {
    if (!question || !question.correctAnswer) return false;
    const correctSet = new Set(
        String(question.correctAnswer)
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
    );
    return userAnswer && correctSet.has(String(userAnswer).trim());
};

// Get option letters as array
export const getOptionLetters = () => ['A', 'B', 'C', 'D', 'E'];

// Get options for a question as array
export const getQuestionOptions = (question) => {
    return getOptionLetters()
        .map(k => ({ key: k, val: question[`option${k}`] }))
        .filter(o => o.val);
};

const helpers = {
    shuffle,
    shuffleQuestionOptions,
    stripUndefinedDeep,
    formatTime,
    calculateScore,
    isAnswerCorrect,
    getOptionLetters,
    getQuestionOptions,
};

export default helpers;
