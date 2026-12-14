import { getMarkup, queryMarkup } from '../testUtils/markup';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import RichTextEditor from './RichTextEditor';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';

test('preserves supported formatting and strips unsafe pasted markup', () => {
    const output = document.createElement('div');
    output.innerHTML = sanitizeRichHtml('<p style="color:#1d4ed8;text-align:center;position:fixed"><strong>Nhận xét</strong></p><a href="javascript:bad()">Xem</a><img src="/image.png" onerror="bad()"><iframe src="/bad"></iframe>');
    expect(getMarkup(output, 'p')).toHaveStyle({ color: '#1d4ed8', textAlign: 'center' });
    expect(getMarkup(output, 'p').style.position).toBe('');
    expect(getMarkup(output, 'strong')).toHaveTextContent('Nhận xét');
    expect(getMarkup(output, 'a')).not.toHaveAttribute('href');
    expect(getMarkup(output, 'img')).not.toHaveAttribute('onerror');
    expect(queryMarkup(output, 'iframe')).toBeNull();
});

test('accepts Vietnamese composition, updates external HTML and respects read-only mode', () => {
    const onChange = jest.fn();
    const { rerender } = render(<RichTextEditor ariaLabel="Nhận xét chung" value="<p>Nội dung cũ</p>" onChange={onChange} />);
    const textbox = screen.getByRole('textbox', { name: 'Nhận xét chung' });
    expect(textbox).toHaveTextContent('Nội dung cũ');
    fireEvent.compositionStart(textbox);
    textbox.innerHTML = '<p>Tiến bộ</p>';
    fireEvent.input(textbox);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.compositionEnd(textbox);
    expect(onChange).toHaveBeenCalledWith('<p>Tiến bộ</p>');
    rerender(<RichTextEditor ariaLabel="Nhận xét chung" value="<p><strong>Nhận xét mới</strong></p>" disabled onChange={onChange} />);
    expect(getMarkup(textbox, 'strong')).toHaveTextContent('Nhận xét mới');
    expect(textbox).toHaveAttribute('contenteditable', 'false');
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
});

test('compact editor expands for formatting and preserves the draft when collapsed', () => {
    const onChange = jest.fn();
    render(<RichTextEditor compact ariaLabel="Ghi chú" onChange={onChange} />);
    const textbox = screen.getByRole('textbox', { name: 'Ghi chú' });
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    textbox.innerHTML = '<p>Ghi chú đang soạn</p>';
    fireEvent.input(textbox);
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng' }));
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thu gọn' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn' }));
    expect(screen.queryByRole('toolbar')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Ghi chú' })).toBe(textbox);
    expect(textbox).toHaveTextContent('Ghi chú đang soạn');
    expect(onChange).toHaveBeenCalledTimes(1);
});
