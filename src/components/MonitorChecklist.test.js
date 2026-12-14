import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import MonitorChecklist from './MonitorChecklist';
jest.mock('antd', () => ({ Modal: ({ children, title }) => <div><h2>{title}</h2>{children}</div> }));
test('shows unfinished evidence and unknown data, with separate continue and close actions', () => {
    const onClose = jest.fn(), onBack = jest.fn(), onEvidence = jest.fn();
    render(<MonitorChecklist mode="close" students={[{ studentId: 'a', displayName: 'An', status: 'completed' }]} desk={{ loaded: false }} events={[{ id: 'e1', studentId: 'a', saveStatus: 'failed' }]} onClose={onClose} onBack={onBack} onEvidence={onEvidence} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Chưa thể xác nhận');
    fireEvent.click(screen.getByRole('button', { name: /An · Lưu thất bại/ }));
    expect(onEvidence).toHaveBeenCalledWith('a');
    fireEvent.click(screen.getByText('Tiếp tục giám sát'));
    expect(onBack).toHaveBeenCalled(); expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Xác nhận đóng giám sát'));
    expect(onClose).toHaveBeenCalledTimes(1);
});
