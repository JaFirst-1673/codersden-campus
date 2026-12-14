import { getMarkup, getAllMarkup, queryMarkup } from '../testUtils/markup';
import { render, screen } from '@testing-library/react';
import PcapQuestionCode from './PcapQuestionCode';

test('highlights nested Python tokens and preserves literal code, indentation and line breaks', () => {
    const code = 'def label():\n    # Example\n    return f"<b>{2 + 3}</b>"\n';
    const { container } = render(<PcapQuestionCode code={code} language="python" />);

    expect(screen.getByText('Python')).toBeInTheDocument();
    expect(getMarkup(container, 'code').textContent).toBe(code);
    expect(getAllMarkup(container, '[data-token="keyword"]')[0].textContent).toBe('def');
    expect(getMarkup(container, '[data-token="comment"]').textContent).toBe('# Example');
    expect(getAllMarkup(container, '[data-token="interpolation"] [data-token="number"]')[0].textContent).toBe('2');
    expect(queryMarkup(container, 'code b')).toBeNull();
});

test('renders an explicitly different code language as plain text', () => {
    const { container } = render(<PcapQuestionCode code="const value = 42;" language="JavaScript" />);
    expect(screen.getByText('JavaScript')).toBeInTheDocument();
    expect(queryMarkup(container, '[data-token]')).toBeNull();
});
