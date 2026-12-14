import React from 'react';
import { prepareContentHtml } from '../utils/prepareContentHtml';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import './publishedRichText.css';

export default function PublishedRichText({ value }) {
    if (typeof value !== 'string' || !value) return null;
    if (!/<\/?[a-z][^>]*>/i.test(value)) {
        return <div className="published-rich-text published-rich-text--plain">{value}</div>;
    }
    return <div className="published-rich-text" dangerouslySetInnerHTML={{
        __html: sanitizeRichHtml(prepareContentHtml(value)),
    }} />;
}
