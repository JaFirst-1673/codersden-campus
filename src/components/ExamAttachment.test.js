import React, { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Form, message } from 'antd';
import { uploadBytesResumable } from 'firebase/storage';
import { authorizeProtectedSubmissionUpload, submissionFileUrl } from '../services/firebase/submissionFiles';
import ExamAttachment from './ExamAttachment';

jest.mock('../firebaseConfig', () => ({ storage: {} }));
jest.mock('firebase/app', () => ({ getApp: () => ({ options: { storageBucket: 'demo' } }) }));
jest.mock('firebase/functions', () => ({ getFunctions: jest.fn(), httpsCallable: jest.fn() }));
jest.mock('firebase/storage', () => ({ ref: jest.fn(), uploadBytesResumable: jest.fn() }));
jest.mock('../services/firebase/submissionFiles', () => ({
    ...jest.requireActual('../services/firebase/submissionFiles'),
    authorizeProtectedSubmissionUpload: jest.fn(),
}));

const old = submissionFileUrl('exam_submissions/test/old.zip');
const next = 'exam_submissions/test/new.zip';
let finish, fail, cancel, form;
function Room({ active = true, ended = false, initial = old }) {
    const [busy, setBusy] = useState(false);
    const [instance] = Form.useForm();
    form = instance;
    return <Form form={instance} initialValues={{ fileLinkAnswer: initial }}>
        <div hidden={!active}>
            <Form.Item name="fileLinkAnswer" noStyle>
                <ExamAttachment examId="test" active={active} ended={ended} disabled={ended}
                    onUploadingChange={setBusy} />
            </Form.Item>
        </div>
        <button type="button" disabled={busy}>Submit</button>
    </Form>;
}

beforeEach(() => {
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
    for (const key of ['info', 'success', 'error', 'warning']) jest.spyOn(message, key).mockImplementation(() => {});
    authorizeProtectedSubmissionUpload.mockResolvedValue(next);
    cancel = jest.fn();
    uploadBytesResumable.mockImplementation(() => {
        const task = new Promise((resolve, reject) => {
            finish = () => resolve({ ref: { fullPath: next } });
            fail = reject;
        });
        return Object.assign(task, { cancel, on: () => () => {} });
    });
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });
const saved = () => form.getFieldsValue(true).fileLinkAnswer;
const submit = () => screen.getByText('Submit');
async function choose() {
    const file = new File(['data'], 'new.zip');
    await act(async () => {
        fireEvent.change(document.querySelector('input[type=file]'), { target: { files: [file] } });
    });
}

test('an active transfer continues across questions and replaces the old file only on success', async () => {
    const view = render(<Room />);
    await choose();
    view.rerender(<Room active={false} />);
    expect(submit()).toBeDisabled();
    expect(saved()).toBe(old);
    expect(cancel).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(saved()).toBe(submissionFileUrl(next));
    expect(submit()).toBeEnabled();
    view.rerender(<Room />);
    expect(screen.getByText('new.zip')).toBeVisible();
});

test('leaving during authorization prevents a delayed transfer', async () => {
    let grant;
    authorizeProtectedSubmissionUpload.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
    const view = render(<Room />);
    await choose();
    view.rerender(<Room active={false} />);
    view.rerender(<Room />);
    await act(async () => grant(next));
    expect(uploadBytesResumable).not.toHaveBeenCalled();
    expect(saved()).toBe(old);
    expect(submit()).toBeEnabled();
});

test.each(['authorization', 'start', 'network', 'cancel', 'timeout', 'end'])('releases busy state and retains attachment on %s', async reason => {
    if (reason === 'authorization') authorizeProtectedSubmissionUpload.mockRejectedValueOnce(new Error('offline'));
    if (reason === 'start') uploadBytesResumable.mockImplementationOnce(() => { throw new Error('offline'); });
    if (reason === 'timeout') jest.useFakeTimers();
    const view = render(<Room />);
    await choose();
    if (reason === 'network') await act(async () => fail(new Error('offline')));
    if (reason === 'cancel') fireEvent.click(screen.getByText('Hủy tải'));
    if (reason === 'timeout') act(() => jest.advanceTimersByTime(60001));
    if (reason === 'end') view.rerender(<Room ended />);
    if (['cancel', 'timeout', 'end'].includes(reason)) {
        expect(cancel).toHaveBeenCalled();
        await act(async () => finish());
    }
    expect(saved()).toBe(old);
    expect(submit()).toBeEnabled();
});

test('external URL is labelled as a link, removal is explicit', () => {
    render(<Room initial="https://example.invalid/doc" />);
    expect(screen.getByText('Liên kết bài làm hiện tại')).toBeVisible();
    expect(screen.queryByText('Tệp đính kèm hiện tại')).toBeNull();
    fireEvent.click(screen.getByText('Gỡ liên kết'));
    expect(saved()).toBe('');
});
