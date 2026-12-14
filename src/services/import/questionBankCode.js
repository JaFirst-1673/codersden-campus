const legacyPythonPrompt = /^(What is the output of this code\?)[ \t]*(?:\r?\n)+([\s\S]+)$/i;
const pythonLine = /^(?:[\w.]+\s*=(?!=)|[\w.]+\(|@|(?:from|import|def|class|with|for|while|assert|raise)\s|try:)/;

export function resolveQuestionBankCode(question, loCode = '') {
    let questionText = String(question.questionText || '').trim();
    let codeSnippet = String(question.codeSnippet || '').trim();
    let codeLanguage = String(question.codeLanguage || '').trim();
    const isPcap = loCode.startsWith('PCAP-31-03-');
    if (isPcap && !codeSnippet) {
        const match = questionText.match(legacyPythonPrompt);
        if (match && pythonLine.test(match[2].trim())) {
            [, questionText, codeSnippet] = match;
            codeSnippet = codeSnippet.trim();
        }
    }
    if (isPcap && codeSnippet && !codeLanguage) codeLanguage = 'python';
    return { questionText, codeSnippet, codeLanguage, hasCode: Boolean(codeSnippet) };
}

export function readQuestionBankWordContent(block) {
    const fence = block.match(/```(?:([\w+#.-]+)[ \t]*\r?\n)?([\s\S]*?)```/);
    const firstOption = block.search(/\n[ \t]*[A-E]\.(?=[ \t\r\n])/i);
    // Keep fenced snippets out of the text scanned for option labels and metadata.
    const statementFence = fence && (firstOption < 0 || fence.index < firstOption) ? fence : null;
    const source = statementFence
        ? block.slice(0, statementFence.index) + block.slice(statementFence.index + statementFence[0].length)
        : block;
    const question = source.match(/Câu\s*\d+\s*:\s*([\s\S]*?)(?=\n[ \t]*(?:\[Code:|[A-E]\.(?=[ \t\r\n])|Đáp án:)|$)/i);
    const taggedCode = source.match(/\[Code:\s*([^\]]+)\]([\s\S]*?)(?=\n[ \t]*(?:[A-E]\.(?=[ \t\r\n])|Đáp án:)|$)/i);

    const options = Object.fromEntries(Array.from(
        source.matchAll(/\n[ \t]*([A-E])\.(?=[ \t\r\n])([\s\S]*?)(?=\n[ \t]*(?:[A-E]\.(?=[ \t\r\n])|Đáp án:)|$)/gi),
        match => [match[1].toUpperCase(), match[2].trim()],
    ));

    return {
        source,
        options,
        questionText: question?.[1]?.trim() || '',
        codeLanguage: taggedCode?.[1]?.trim() || statementFence?.[1] || '',
        codeSnippet: statementFence?.[2]?.trim() || taggedCode?.[2]?.trim() || '',
    };
}
