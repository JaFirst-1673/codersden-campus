import { settle } from '../testUtils/settle';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ScreenBookmark from './ScreenBookmark';
import { monitoringApi, blobBase64 } from '../services/proctoring/monitoringApi';
import { captureEvidence } from '../services/proctoring/captureEvidence';
jest.mock('../services/proctoring/monitoringApi');
jest.mock('../services/proctoring/captureEvidence');
jest.mock('antd', () => ({ Modal: ({ children }) => <div>{children}</div> }));
beforeEach(() => {
    Object.defineProperty(global, 'crypto', { configurable: true, value: { randomUUID: jest.fn(() => 'bookmark') } });
    URL.createObjectURL = jest.fn(() => 'blob:bookmark'); URL.revokeObjectURL = jest.fn();
    blobBase64.mockResolvedValue('jpeg');
});
test('captures once on opening and retries same image/id; saves note and cleans preview without stopping stream', async () => {
    const stream = {}, saved = jest.fn();
    captureEvidence.mockResolvedValue({ blob: new Blob(['frame']), capturedAt: 100 });
    monitoringApi.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ id: 'bookmark', imagePath: 'image.jpg' });
    const { unmount } = render(<ScreenBookmark examId="exam" student={{ studentId: 's', displayName: 'An' }} stream={stream} onSaved={saved} onClose={jest.fn()} />);
    await settle();
    fireEvent.change(screen.getByLabelText('Ghi chú xem lại'), { target: { value: 'Câu 3' } });
    fireEvent.click(screen.getByText('Lưu để xem lại')); await settle();
    expect(saved).not.toHaveBeenCalled(); expect(screen.getByRole('alert')).toHaveTextContent('Offline');
    fireEvent.click(screen.getByText('Lưu để xem lại')); await settle();
    expect(captureEvidence).toHaveBeenCalledTimes(1);
    expect(monitoringApi.mock.calls[0][2]).toEqual(monitoringApi.mock.calls[1][2]);
    expect(monitoringApi).toHaveBeenLastCalledWith('exam', 'saveEvent', expect.objectContaining({ type: 'MANUAL', note: 'Câu 3', capturedAt: 100 }));
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ saveStatus: 'saved' }));
    unmount(); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:bookmark');
});
test('missing stream allows an explicit note-only bookmark without pretending an image exists', async () => {
    captureEvidence.mockRejectedValue(new Error('Không có hình'));
    monitoringApi.mockResolvedValue({ id: 'bookmark', imagePath: null });
    render(<ScreenBookmark examId="exam" student={{ studentId: 's' }} onSaved={jest.fn()} onClose={jest.fn()} />);
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('không có ảnh');
    fireEvent.click(screen.getByText('Lưu để xem lại')); await settle();
    expect(monitoringApi.mock.calls[0][2].image).toBeNull();
});

test('starts screen and camera captures together and saves both timestamps in one event', async () => {
    const camera = {}, screenStream = {};
    let resolveCamera;
    captureEvidence.mockImplementation(stream => stream === camera
        ? new Promise(resolve => { resolveCamera = resolve; })
        : Promise.resolve({ blob: new Blob(['screen']), capturedAt: 120 }));
    monitoringApi.mockResolvedValue({ id: 'bookmark', imagePath: 'camera.jpg', screenImagePath: 'screen.jpg' });
    render(<ScreenBookmark examId="exam" student={{ studentId: 's' }} source="camera" stream={camera}
        screenStream={screenStream} onSaved={jest.fn()} onClose={jest.fn()} />);
    expect(captureEvidence.mock.calls).toEqual([[camera], [screenStream]]);
    expect(screen.getByText('Lưu để xem lại')).toBeDisabled();
    await act(async () => { resolveCamera({ blob: new Blob(['camera']), capturedAt: 100 }); });
    expect(screen.getByAltText('Ảnh sự kiện · Camera')).toBeInTheDocument();
    expect(screen.getByAltText('Ảnh sự kiện · Màn hình')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Lưu để xem lại')); await settle();
    expect(monitoringApi).toHaveBeenCalledTimes(1);
    expect(monitoringApi).toHaveBeenLastCalledWith('exam', 'saveEvent', expect.objectContaining({
        type: 'MANUAL', image: 'jpeg', screenImage: 'jpeg', capturedAt: 100, screenCapturedAt: 120,
    }));
});
