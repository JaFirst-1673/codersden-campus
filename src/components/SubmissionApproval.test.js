import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import SubmissionApproval from './SubmissionApproval';
import {monitoringApi} from '../services/proctoring/monitoringApi';
jest.mock('../services/proctoring/monitoringApi', () => ({monitoringApi:jest.fn()}));
test('only pending active attempts can be approved, with the exact request version', async () => {
    monitoringApi.mockResolvedValue({status:'completed'});
    const select = jest.fn();
    render(<SubmissionApproval examId="exam" onSelect={select} students={[
        {studentId:'a',displayName:'An',status:'in_progress',submissionState:'pending',submissionRequestId:'r1'},
        {studentId:'b',displayName:'Binh',status:'completed',submissionState:'pending'},
    ]} />);
    expect(screen.queryByText(/Binh/)).toBeNull();
    fireEvent.click(screen.getByText('An · Xem bài')); expect(select).toHaveBeenCalledWith('a');
    fireEvent.click(screen.getByText('Duyệt hoàn tất'));
    await waitFor(() => expect(monitoringApi).toHaveBeenCalledWith('exam','approveSubmission',{studentId:'a',requestId:'r1'}));
});

test('expired attempts with saved answers are recoverable without a live connection', async () => {
    const exam = { requireSubmissionApproval: true, durationMinutes: 1, essayQuestions: [{}] };
    const now = Date.now();
    const saved = { studentId: 'a', displayName: 'An', status: 'in_progress',
        startedAt: new Date(now - 120000).toISOString(), answersSavedAt: now - 60000,
        answers: { essayAnswers: ['Bài đã lưu'] } };
    const select = jest.fn();
    render(<SubmissionApproval examId="exam" exam={exam} onSelect={select} students={[
        saved,
        { ...saved, studentId: 'b', displayName: 'Bình', extraTimeSeconds: 180 },
        { ...saved, studentId: 'c', displayName: 'Chi', answers: { essayAnswers: [''] } },
    ]} />);
    expect(screen.getByText('Đã hết giờ, còn bản tự lưu (1)')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'An · Xem bản lưu' }));
    expect(select).toHaveBeenCalledWith('a');
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt bản tự lưu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hoàn tất' }));
    await waitFor(() => expect(monitoringApi).toHaveBeenCalledWith('exam', 'approveSavedSubmission',
        { studentId: 'a', answersSavedAt: saved.answersSavedAt }));
});
