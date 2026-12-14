import { getMarkup, queryMarkup } from '../testUtils/markup';
import React from 'react';
import { render, screen } from '@testing-library/react';
import PublishedRichText from './PublishedRichText';

test('shows old plain text and renders the new editor formatting for viewers', () => {
    const { container, rerender } = render(<PublishedRichText value={'Dòng 1\nĐiểm < 10'} />);
    expect(screen.getByText(/Dòng 1/).textContent).toBe('Dòng 1\nĐiểm < 10');

    rerender(<PublishedRichText value={'<p style="color:#1d4ed8"><strong>Nhận xét</strong></p><ul><li>Ôn bài</li></ul><table><tr><td>Tiến bộ</td></tr></table><a href="https://example.com">Xem tài liệu</a><pre>print(&quot;Chào&quot;)</pre><img src="/test.png" onerror="bad()"><script>bad()</script>'} />);
    expect(screen.getByText('Nhận xét').tagName).toBe('STRONG');
    expect(screen.getByRole('paragraph')).toHaveStyle({ color: '#1d4ed8' });
    expect(screen.getByRole('listitem')).toHaveTextContent('Ôn bài');
    expect(screen.getByRole('cell')).toHaveTextContent('Tiến bộ');
    expect(screen.getByRole('link', { name: 'Xem tài liệu' })).toHaveAttribute('href', 'https://example.com');
    expect(screen.getByText('print("Chào")').tagName).toBe('PRE');
    expect(getMarkup(container, 'img')).not.toHaveAttribute('onerror');
    expect(queryMarkup(container, 'script')).toBeNull();
});
