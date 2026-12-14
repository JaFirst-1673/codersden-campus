import React, { memo } from 'react';
import { CodeOutlined } from '../theme/outlinedIcons';
import Prism from 'prismjs/components/prism-core';
import 'prismjs/components/prism-python';

function renderTokens(tokens) {
    return tokens.map((token, index) => {
        if (typeof token === 'string') return token;
        return (
            <span key={index} data-token={token.type}>
                {Array.isArray(token.content) ? renderTokens(token.content) : token.content}
            </span>
        );
    });
}

function PcapQuestionCode({ code, language }) {
    const name = language?.trim() || 'Python';
    const isPython = /^(?:python(?: ?3)?|py)$/i.test(name);
    const content = isPython ? renderTokens(Prism.tokenize(code, Prism.languages.python)) : code;

    return (
        <div className="pcap-question-code">
            <span><CodeOutlined aria-hidden="true" /> {isPython ? 'Python' : name}</span>
            <pre><code>{content}</code></pre>
        </div>
    );
}

export default memo(PcapQuestionCode);
