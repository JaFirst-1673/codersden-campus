import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Input } from 'antd';
import { isComposingInput, useSearchInput } from './useSearchInput';

function SearchExample(props) {
    const { query, clear, inputProps } = useSearchInput(props);
    return <>
        <Input aria-label="Tìm" {...inputProps} allowClear />
        <output aria-label="Bộ lọc">{query}</output>
        <button onClick={clear}>Xóa bộ lọc</button>
    </>;
}

test('keeps interim text in the field and runs the filter on composition end', () => {
    render(<SearchExample />);
    const field = screen.getByRole('textbox', { name: 'Tìm' });
    const filter = screen.getByLabelText('Bộ lọc');
    act(() => field.focus());
    fireEvent.change(field, { target: { value: 'Học' } });
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: 'Học phan' } });
    expect(field).toHaveValue('Học phan');
    expect(filter).toHaveTextContent(/^Học$/);
    fireEvent.change(field, { target: { value: 'Học phần' } });
    fireEvent.compositionEnd(field);
    expect(filter).toHaveTextContent(/^Học phần$/);
    expect(field).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(field).toHaveValue('');
    expect(filter).toBeEmptyDOMElement();
});

test('detects the Safari IME key event even when isComposing is false', () => {
    expect(isComposingInput({ nativeEvent: { keyCode: 229, isComposing: false } })).toBe(true);
    expect(isComposingInput({ keyCode: 13, isComposing: false })).toBe(false);
});

test('restores a controlled query and only publishes confirmed IME text', () => {
    const onQueryChange = jest.fn();
    const { rerender } = render(<SearchExample value="Học" onQueryChange={onQueryChange} />);
    const field = screen.getByRole('textbox', { name: 'Tìm' });
    expect(field).toHaveValue('Học');
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: 'Học phan' } });
    expect(field).toHaveValue('Học phan');
    expect(screen.getByLabelText('Bộ lọc')).toHaveTextContent(/^Học$/);
    expect(onQueryChange).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'Học phần' } });
    fireEvent.compositionEnd(field);
    expect(field).toHaveValue('Học phần');
    expect(onQueryChange).toHaveBeenCalledTimes(1);
    expect(onQueryChange).toHaveBeenCalledWith('Học phần');

    rerender(<SearchExample value="Từ đường dẫn" onQueryChange={onQueryChange} />);
    expect(field).toHaveValue('Từ đường dẫn');
    fireEvent.click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    expect(onQueryChange).toHaveBeenLastCalledWith('');
});
