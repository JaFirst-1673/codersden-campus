import { readQuestionBankWordContent, resolveQuestionBankCode } from './questionBankCode';

const lo = 'PCAP-31-03-4.1';
const snippet = 'class A:\n    x = 0\n\nA.x += 1\nprint(A.x)';

test('keeps a Python class attribute in tagged code and extracts the actual options', () => {
    const question = readQuestionBankWordContent(
        'Câu 1: What is printed?\n[Code: python]\n' + snippet + '\nA. 1\nB. 2\nĐáp án: A',
    );
    expect(question.codeSnippet).toBe(snippet);
    expect(question.options).toEqual({ A: '1', B: '2' });
    expect(resolveQuestionBankCode(question, lo).hasCode).toBe(true);
});

test('keeps answer-like lines inside a fenced snippet out of the options', () => {
    const code = 'print("""\nA. Embedded text\nB. More text\n""")';
    const question = readQuestionBankWordContent(
        'Câu 1: What is printed?\n```python\n' + code + '\n```\nA. One\nB. Two\nĐáp án: B',
    );
    expect(question.questionText).toBe('What is printed?');
    expect(question.codeLanguage).toBe('python');
    expect(question.codeSnippet).toBe(code);
    expect(question.options).toEqual({ A: 'One', B: 'Two' });
});

test('recognizes code embedded in the legacy PCAP question prompt', () => {
    const question = readQuestionBankWordContent('Câu 1: What is the output of this code?\n\n' + snippet + '\nA. 1\nB. 2\nĐáp án: A');
    expect(resolveQuestionBankCode(question, lo)).toEqual({
        questionText: 'What is the output of this code?',
        codeSnippet: snippet,
        codeLanguage: 'python',
        hasCode: true,
    });
});

test('recognizes an explicit code cell and leaves a theory question as prose', () => {
    expect(resolveQuestionBankCode({ questionText: 'What is printed?', codeSnippet: snippet }, lo))
        .toMatchObject({ hasCode: true, codeLanguage: 'python' });
    expect(resolveQuestionBankCode({ questionText: 'print() writes to which stream?' }, lo))
        .toMatchObject({ hasCode: false, codeSnippet: '' });
});
