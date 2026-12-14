import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { httpsCallable } from 'firebase/functions';
import { EducationMailDialog } from './EducationMail';

jest.mock('firebase/functions', () => ({ getFunctions: jest.fn(), httpsCallable: jest.fn() }));

test('selects any subset and explains sender authentication failures', async () => {
    const call = jest.fn(async ({ action }) => ({ data: action === 'preview' ? {
        title: 'Bài tập 1', className: 'Lớp', subject: 'Bài tập mới', recipients: [
            { id: 'a', name: 'An' }, { id: 'b', name: 'Bình' }, { id: 'c', name: 'Cường', reason: 'Thiếu email cá nhân hợp lệ' },
        ],
    } : { sent: 0, skipped: 0, failed: ['An'], failureCodes: ['authentication'] } }));
    httpsCallable.mockReturnValue(call);
    Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'request-test' } });
    render(<EducationMailDialog kind="assignment" resourceId="task" onClose={() => {}} />);
    const all = await screen.findByRole('checkbox', { name: 'Chọn tất cả đủ điều kiện' });
    expect(screen.queryByRole('checkbox', { name: /Cường/ })).not.toBeInTheDocument();
    fireEvent.click(all);
    expect(screen.getByRole('button', { name: /Gửi 2 email/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bình' }));
    fireEvent.click(screen.getByRole('button', { name: /Gửi 1 email/ }));
    await waitFor(() => expect(call).toHaveBeenCalledWith(expect.objectContaining({ action: 'send', studentIds: ['a'] })));
    expect(await screen.findByText(/Gmail từ chối xác thực/)).toBeVisible();
});

test('shows module absence counts and why each student can or cannot receive an alert', async () => {
    const call = jest.fn(async () => ({ data: {
        title: 'Điểm danh · Học phần 8', className: 'Lớp', subject: 'Cảnh báo chuyên cần',
        recipients: [
            { id: 'a', name: 'An', absenceCount: 3, reason: '' },
            { id: 'b', name: 'Bình', absenceCount: 2, reason: 'Chưa vượt mức 2 buổi vắng' },
            { id: 'c', name: 'Cường', absenceCount: 4, reason: 'Thiếu email cá nhân hợp lệ' },
        ],
    } }));
    httpsCallable.mockReturnValue(call);
    render(<EducationMailDialog kind="attendance" resourceId="lesson-8" onClose={() => {}} />);
    expect(await screen.findByRole('checkbox', { name: 'An' })).toBeEnabled();
    expect(screen.getByText('3 buổi vắng')).toBeInTheDocument();
    expect(screen.getByText('Vượt mức 2 buổi vắng')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Chưa đủ điều kiện', { selector: 'summary' }));
    expect(screen.getByText('2 buổi vắng')).toBeInTheDocument();
    expect(screen.getByText('Chưa vượt mức 2 buổi vắng')).toBeInTheDocument();
    expect(screen.getByText('4 buổi vắng')).toBeInTheDocument();
    expect(screen.getByText('Thiếu email cá nhân hợp lệ')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Cường' })).not.toBeInTheDocument();
});

test('shows who already received an email and only enables a reminder after a change', async () => {
    httpsCallable.mockReturnValue(jest.fn(async () => ({ data: {
        title: 'Điểm danh · Học phần 8', className: 'Lớp', subject: 'Cảnh báo chuyên cần',
        recipients: [
            { id: 'a', name: 'An', lastSentAt: 1796011200000, absenceCount: 3, reason: 'Nội dung chưa thay đổi kể từ lần gửi trước' },
            { id: 'b', name: 'Bình', lastSentAt: 1796011200000, absenceCount: 4, changed: true, change: 'Số buổi vắng thay đổi từ 3 thành 4 buổi', reason: '' },
        ],
    } })));
    render(<EducationMailDialog kind="attendance" resourceId="lesson-8" onClose={() => {}} />);
    expect(await screen.findByRole('checkbox', { name: 'Bình' })).toBeEnabled();
    expect(screen.queryByRole('checkbox', { name: 'An' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Đã gửi', { selector: 'summary' }));
    expect(screen.getByText('Nội dung chưa thay đổi kể từ lần gửi trước', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Có thể nhắc lại')).toBeInTheDocument();
    expect(screen.getByText('Số buổi vắng thay đổi từ 3 thành 4 buổi', { exact: false })).toBeInTheDocument();
});

test('previews the actual absence count for the chosen learner before sending', async () => {
    const call = jest.fn(async ({ previewStudentId }) => ({ data: previewStudentId ? {
        html: '<p>Bạn đã vắng 4 buổi trong học phần này</p>',
    } : {
        title: 'Điểm danh · Học phần 8', className: 'Lớp', subject: 'Cảnh báo chuyên cần',
        recipients: [
            { id: 'b', name: 'Bình', absenceCount: 4, reason: '' },
            { id: 'a', name: 'An', absenceCount: 2, reason: 'Chưa vượt mức 2 buổi vắng' },
        ],
    } }));
    httpsCallable.mockReturnValue(call);
    render(<EducationMailDialog kind="attendance" resourceId="lesson-8" onClose={() => {}} />);
    expect(await screen.findByTitle('Mẫu email gửi học viên'))
        .toHaveAttribute('srcdoc', '<p>Bạn đã vắng 4 buổi trong học phần này</p>');
    expect(screen.getByText('Đang xem cho')).toHaveTextContent('Đang xem cho Bình');
    expect(call).toHaveBeenLastCalledWith({ action: 'preview', kind: 'attendance', resourceId: 'lesson-8', previewStudentId: 'b' });
});

test('switches the personalized exam preview without changing the send selection', async () => {
    const call = jest.fn(async ({ previewStudentId }) => ({ data: previewStudentId ? {
        html: `<p>Email cho ${previewStudentId}</p>`,
    } : {
        title: 'Kiểm tra lần 1', className: 'Lớp', subject: "[Coder's Den] Nhắc nộp bài thi",
        recipients: [
            { id: 'a', name: 'An', reason: '', canPreview: true },
            { id: 'b', name: 'Bình', reason: '', canPreview: true },
        ],
    } }));
    httpsCallable.mockReturnValue(call);
    render(<EducationMailDialog kind="exam" resourceId="exam-1" initialStudentId="a" onClose={() => {}} />);
    expect(await screen.findByTitle('Mẫu email gửi học viên')).toHaveAttribute('srcdoc', '<p>Email cho a</p>');
    fireEvent.click(screen.getByRole('button', { name: 'Xem email của Bình' }));
    expect(await screen.findByTitle('Mẫu email gửi học viên')).toHaveAttribute('srcdoc', '<p>Email cho b</p>');
    expect(screen.getByRole('checkbox', { name: 'An' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Bình' })).not.toBeChecked();
    expect(screen.getByText("[Coder's Den] Nhắc nộp bài thi")).toBeInTheDocument();
});

test('selects a second reminder only for a learner who still has work to submit', async () => {
    const subject = "[Coder's Den] Cảnh báo lần 2 · Bài tập 1";
    const call = jest.fn(async ({ action, previewStudentId }) => ({ data: action === 'send'
        ? { sent: 1, skipped: 0, failed: [] }
        : previewStudentId ? { subject, html: '<p>Cảnh báo lần 2</p>' }
            : { title: 'Bài tập 1', className: 'Lớp', subject: 'Nhắc nộp bài tập', recipients: [
                { id: 'a', name: 'An', lastSentAt: 1796011200000, nextReminderNumber: 2 },
                { id: 'b', name: 'Bình', lastSentAt: 1796011200000, nextReminderNumber: 2, reason: 'Đã nộp bài tập' },
            ] } }));
    httpsCallable.mockReturnValue(call);
    Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'work-reminder' } });
    render(<EducationMailDialog kind="assignment" resourceId="task" onClose={() => {}} />);
    expect(await screen.findByText(subject)).toBeInTheDocument();
    expect(screen.getByText('Nhắc lần 2')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Bình' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'An' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi 1 email' }));
    expect(await screen.findByRole('button', { name: 'Chọn người nhận lại' })).toBeEnabled();
    expect(call).toHaveBeenCalledWith(expect.objectContaining({
        action: 'send', studentIds: ['a'], reminderNumbers: { a: 2 },
    }));
});

test('lets staff select linked parents and sends only to the checked parent group', async () => {
    const call = jest.fn(async ({ action, audience, previewStudentId }) => ({ data: action === 'send'
        ? { sent: 1, skipped: 0, failed: [] }
        : previewStudentId ? { html: '<p>Báo cáo của Minh Anh</p>' }
            : {
                subject: '[Teky Pathway] Báo cáo', title: 'Học phần 8 · Buổi 9', className: 'Lớp A',
                recipients: audience === 'parents'
                    ? [{ id: 'parent', name: 'Ngọc', learnerId: 'learner', learnerName: 'Minh Anh', reason: '' }]
                    : [{ id: 'learner', name: 'Minh Anh', reason: '' }],
            } }));
    httpsCallable.mockReturnValue(call);
    Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'request-test' } });
    render(<EducationMailDialog kind="report" resourceId="lesson-9" initialStudentId="learner" onClose={() => {}} />);
    expect(await screen.findByRole('checkbox', { name: 'Minh Anh' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Phụ huynh' }));
    const parent = await screen.findByRole('checkbox', { name: 'Ngọc' });
    expect(parent).not.toBeChecked();
    expect(screen.getByText('Phụ huynh của Minh Anh')).toBeInTheDocument();
    fireEvent.click(parent);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi 1 email' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith(expect.objectContaining({
        action: 'send', kind: 'report', audience: 'parents', studentIds: ['parent'],
    })));
});

test('shows the last PCAP email and lets staff select the learner again in a fresh send', async () => {
    const call = jest.fn(async ({ action, previewStudentId }) => ({ data: action === 'send'
        ? { sent: 1, skipped: 0, failed: [], warningsUpdated: 1 }
        : previewStudentId ? { html: '<p>Chưa ghi nhận lần ôn tập nào</p>' }
            : {
                title: 'Ôn luyện PCAP', className: 'Lớp', subject: 'PCAP · Nhắc ôn tập',
                recipients: [{
                    id: 'a', name: 'An', reason: '', lastSentAt: 1796011200000,
                    recipientsLine: 'Chưa ghi nhận lần ôn tập nào',
                }],
            } }));
    httpsCallable.mockReturnValue(call);
    const randomUUID = jest.fn().mockReturnValueOnce('first').mockReturnValueOnce('second');
    Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID } });
    render(<EducationMailDialog kind="pcapInactivity" resourceId="class" onClose={() => {}} />);
    const firstChoice = await screen.findByRole('checkbox', { name: 'An' });
    expect(firstChoice).toBeEnabled();
    expect(screen.getByText('Chưa ghi nhận lần ôn tập nào')).toBeInTheDocument();
    expect(screen.getByText(/Gửi gần nhất/)).toBeInTheDocument();
    expect(screen.getByText(/Cân nhắc trước khi gửi lại/)).toBeInTheDocument();
    fireEvent.click(firstChoice);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi 1 email' }));
    expect(await screen.findByText(/Đã ghi lượt gửi lại vào 1 cảnh báo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn người nhận lại' }));
    const secondChoice = await screen.findByRole('checkbox', { name: 'An' });
    expect(secondChoice).toBeEnabled();
    expect(secondChoice).not.toBeChecked();
    fireEvent.click(secondChoice);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi 1 email' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith(expect.objectContaining({ action: 'send', requestId: 'second' })));
    await screen.findByText(/Đã ghi lượt gửi lại vào 1 cảnh báo/);
});

test('counts groups rather than individual messages for private project deliveries', async () => {
    httpsCallable.mockReturnValue(async ({ action }) => ({ data: action === 'preview' ? {
        title: 'Đồ án', className: 'Lớp', subject: 'Giao đồ án', recipientUnit: 'nhóm',
        recipients: [{ id: 'a', name: 'Nhóm A', recipientsLine: 'Gửi riêng · An, Bình' }],
    } : { sent: 1, skipped: 0, failed: [] } }));
    Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'request-group' } });
    render(<EducationMailDialog kind="projectBrief" resourceId="project" onClose={() => {}} />);
    const all = await screen.findByRole('checkbox', { name: 'Chọn tất cả đủ điều kiện' });
    if (!all.checked) fireEvent.click(all);
    fireEvent.click(screen.getByRole('button', { name: 'Gửi cho 1 nhóm' }));
    expect(await screen.findByText(/Đã gửi đủ cho 1 nhóm/)).toBeInTheDocument();
});
