import { buildQueries } from '@testing-library/dom';

// For tests of exact markup (sanitized HTML, syntax tokens, hidden upload inputs).
// Unlike querySelector, single matches fail on ambiguous markup.
const queryAll = (root, selector) => Array.from(root.querySelectorAll(selector));
export const [queryMarkup, getAllMarkup, getMarkup] = buildQueries(
    queryAll,
    (_, selector) => `More than one element matches ${selector}`,
    (_, selector) => `No element matches ${selector}`,
);
