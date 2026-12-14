import { Form } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import CodeClassAuthor from './CodeClassAuthor';

jest.mock('react-markdown', () => () => null);
jest.mock('./RichTextEditor', () => () => null);
jest.mock('./QuestionImages', () => () => null);
jest.mock('./CodeClassSuiteField', () => () => null);

test('one paper selector controls both starter editors and persists C++ through the form', async () => {
    window.matchMedia ||= () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    window.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };
    const ref = { current: null };
    render(<Form ref={ref} initialValues={{ codeProblems:[{title:'A'},{title:'B'}] }}><CodeClassAuthor /></Form>);
    const select = screen.getByRole('combobox', {name:/Ngôn ngữ lập trình của đề/});
    fireEvent.mouseDown(select);
    fireEvent.click((await screen.findAllByText('C++17')).at(-1));
    await waitFor(()=>expect(ref.current.getFieldValue('paperLanguage')).toBe('cpp'));
    expect(screen.getAllByText(/Code khởi đầu · C\+\+17/)).toHaveLength(2);
    expect(screen.queryByText(/Code khởi đầu · Python/)).toBeNull();
});
