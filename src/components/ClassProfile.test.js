import { settle } from '../testUtils/settle';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { httpsCallable } from 'firebase/functions';
import ClassProfile from './ClassProfile';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({ doc: jest.fn(), updateDoc: jest.fn() }));
jest.mock('firebase/functions', () => ({ getFunctions: jest.fn(), httpsCallable: jest.fn() }));

const profile = {
    classroom: { key: 'demo-class', batchType: 'Pathway', classInConfigured: true },
    teachers: [], lessons: [], subjectName: 'Lập trình', canReadClassIn: true,
};

test('shows the username and phone immediately and loads the password on request', async () => {
    const summary = { name: 'Giáo viên mẫu', countryCode: '+84', phone: '0123456789' };
    const account = { ...summary, password: 'Synthetic Pass 01' };
    const call = jest.fn(({ action }) => Promise.resolve({ data: { account: action === 'read' ? account : summary } }));
    const writeText = jest.fn().mockResolvedValue(undefined);
    httpsCallable.mockReturnValue(call);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<ClassProfile {...profile} />);
    expect(await screen.findByText(summary.name)).toBeInTheDocument();
    expect(screen.getByText('+84 0123456789')).toBeInTheDocument();
    expect(call.mock.calls).toEqual([[{ action: 'readSummary', classId: 'demo-class' }]]);
    const copyPhone = await screen.findByRole('button', { name: /Sao chép số/ });
    fireEvent.click(copyPhone);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Xem mật khẩu' }));
    const copyPassword = await screen.findByRole('button', { name: /Sao chép mật khẩu/ });
    expect(call).toHaveBeenCalledWith({ action: 'read', classId: 'demo-class' });
    fireEvent.click(copyPassword);
    await settle();
    expect(writeText.mock.calls).toEqual([[account.phone], [account.password]]);
    expect(screen.queryByText(account.password)).not.toBeInTheDocument();
    expect(screen.queryByText('Chỉnh sửa tài khoản')).not.toBeInTheDocument();
});

test('hides ClassIn for other class types and users without access', () => {
    const { rerender } = render(<ClassProfile {...profile} canReadClassIn={false} />);
    expect(screen.queryByText('ClassIn')).not.toBeInTheDocument();
    rerender(<ClassProfile {...profile} classroom={{ ...profile.classroom, type: 'group' }} />);
    expect(screen.queryByText('ClassIn')).not.toBeInTheDocument();
});
