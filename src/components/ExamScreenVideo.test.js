import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ExamScreenVideo from './ExamScreenVideo';
let play;
beforeEach(() => {
    play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

test('shows a manual play button when autoplay is blocked', async () => {
    play.mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'));
    render(<ExamScreenVideo stream={{}} name="Test" />);
    const button = await screen.findByRole('button', { name: 'Phát video' });
    fireEvent.click(button);
    await waitFor(() => expect(play).toHaveBeenCalledTimes(2));
});

test('does not treat a stream object as a displayed image; cleans up srcObject', async () => {
    const stream = {};
    const { unmount } = render(<ExamScreenVideo stream={stream} name="Test" />);
    const video = screen.getByLabelText('Màn hình của Test');
    expect(video.srcObject).toBe(stream);
    expect(screen.getByRole('status')).toHaveTextContent('Đang chờ hình ảnh');
    Object.defineProperty(video, 'readyState', { configurable: true, value: 2 });
    Object.defineProperty(video, 'videoWidth', { configurable: true, value: 1280 });
    fireEvent.loadedData(video);
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    unmount();
    expect(video.srcObject).toBeNull();
});

test('shows a no-image message instead of leaving a silent black tile', async () => {
    jest.useFakeTimers();
    render(<ExamScreenVideo stream={{}} name="Test" />);
    await act(async () => { jest.advanceTimersByTime(10000); });
    expect(screen.getByRole('status')).toHaveTextContent('chưa phát được hình');
});
