import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onSnapshot } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import SupportResponseGate from './SupportResponseGate';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    collection: jest.fn(), where: jest.fn(), query: jest.fn(), onSnapshot: jest.fn(),
}));
jest.mock('firebase/functions', () => ({ getFunctions: jest.fn(), httpsCallable: jest.fn() }));

test('blocks the learner until all required cases have a stored response', async () => {
    let emit;
    onSnapshot.mockImplementation((_query, _options, callback) => { emit = callback; return jest.fn(); });
    const send = jest.fn().mockResolvedValue({});
    httpsCallable.mockReturnValue(send);
    if (!window.crypto?.randomUUID) Object.defineProperty(window, 'crypto', {
        configurable: true, value: { randomUUID: () => 'test-response-id' },
    });
    const caseData = { caseType: 'academic_warning', status: 'new_request', caseData: { topic: 'Vắng 3 buổi' } };
    const publish = (...items) => act(() => emit({
        metadata: { fromCache: false },
        docs: items.map((item, i) => ({ id: `case-${i}`, data: () => item })),
    }));
    render(<SupportResponseGate studentId="student"><h1>Khu vực học tập</h1></SupportResponseGate>);
    expect(screen.queryByText('Khu vực học tập')).toBeNull();
    publish(caseData, caseData);
    expect(screen.getByText('Vắng 3 buổi')).toBeTruthy();
    const field = screen.getByRole('textbox', { name: 'Phản hồi của bạn' });
    const button = screen.getByRole('button', { name: 'Gửi phản hồi' });
    expect(field.value).toBe('');
    expect(field.hasAttribute('placeholder')).toBe(false);
    expect(screen.queryByText('Xem ví dụ phản hồi')).toBeNull();
    fireEvent.change(field, { target: { value: 'học '.repeat(25) } });
    expect(button.disabled).toBe(true);
    fireEvent.change(field, { target: { value: 'học '.repeat(26) } });
    fireEvent.click(button);
    await waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ caseId: 'case-0' })));
    expect(screen.queryByText('Khu vực học tập')).toBeNull();
    publish({ ...caseData, studentRespondedAt: {} }, caseData);
    expect(screen.queryByText('Khu vực học tập')).toBeNull();
    publish({ ...caseData, studentRespondedAt: {} }, { ...caseData, studentRespondedAt: {} });
    expect(screen.getByText('Khu vực học tập')).toBeTruthy();
});

test.each([true, false])('cache timeout offers retry and accepts a late server response (exam=%s)', allowDuringSession => {
    jest.useFakeTimers();
    try {
        let emit;
        onSnapshot.mockImplementation((_, opts, next) => { emit = next; return jest.fn(); });
        render(<SupportResponseGate studentId="a" classes={[]} allowDuringSession={allowDuringSession}>
            <h1>Ready</h1>
        </SupportResponseGate>);
        act(() => {
            emit({ metadata: { fromCache: true }, docs: [] });
            jest.advanceTimersByTime(15000);
        });
        expect(screen.queryByText('Ready')).toBeNull();
        expect(screen.getByText('Thử lại')).toBeVisible();
        act(() => emit({ metadata: { fromCache: false }, docs: [] }));
        expect(screen.getByText('Ready')).toBeVisible();
    } finally { jest.useRealTimers(); }
});

test('retry ignores old listeners and an admitted exam retains its draft on failure', () => {
    jest.useFakeTimers();
    try {
        let emit, fail;
        onSnapshot.mockImplementation((_, opts, next, error) => { emit = next; fail = error; return jest.fn(); });
        render(<SupportResponseGate studentId="a" classes={[]} allowDuringSession>
            <textarea aria-label="draft" />
        </SupportResponseGate>);
        const previous = emit;
        act(() => fail());
        fireEvent.click(screen.getByText('Thử lại'));
        act(() => {
            previous({ metadata: { fromCache: false }, docs: [] });
            jest.advanceTimersByTime(90000);
        });
        expect(screen.getByText('Thử lại')).toBeVisible();
        act(() => emit({ metadata: { fromCache: false }, docs: [] }));
        fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'work' } });
        act(() => fail());
        expect(screen.getByLabelText('draft')).toHaveValue('work');
    } finally { jest.useRealTimers(); }
});
