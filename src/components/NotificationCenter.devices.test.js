import React from 'react';
import { fireEvent, render, screen, act } from '@testing-library/react';
import { onSnapshot } from 'firebase/firestore';
import { useAuth } from '../context/UserContext';
import NotificationCenter from './NotificationCenter';

jest.mock('../firebaseConfig', () => ({ db: {} }));
jest.mock('react-router-dom', () => ({ Link: ({to, children, ...props}) => <a href={to} {...props}>{children}</a> }));
jest.mock('firebase/firestore', () => ({ onSnapshot: jest.fn(), collection: (_, name) => name }));
jest.mock('../context/UserContext', () => ({useAuth: jest.fn()}));
jest.mock('../components/common/ContentEmpty', () => () => null);

function mount(admin) {
    useAuth.mockReturnValue({ hasRole: role => admin && role === 'admin', userData: {auth:{uid:'mock'}}, allUsers:[], allClasses:[] });
    return render(<NotificationCenter items={[]} banners={[]} dismiss={jest.fn()} />);
}
test('admin sees an incoming browser request and can open the approval list', async () => {
    let emit;
    onSnapshot.mockImplementation((_, opts, callback) => {
        emit = status => callback({metadata:{fromCache:false}, docs:[{data:()=>({name:'Test', devices:[
            {status, label:'Safari',requestId:'sample',expiresAt:Date.now()+60000},
            {status:'pending', label:'Expired',requestId:'old',expiresAt:Date.now()-100},
        ]})}]});
        return jest.fn();
    });
    mount(true);
    act(()=>emit('pending'));
    expect(await screen.findByText(/Test xin truy cập từ Safari/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Thông báo'}));
    const item = screen.getByText('1 yêu cầu truy cập chờ duyệt');
    expect(item.closest('a')).toHaveAttribute('href','/student-devices#cho-duyet');
    act(()=>emit('approved'));
    expect(item).not.toBeInTheDocument();
});
test('non-admin accounts never subscribe to browser approvals', () => {
    mount(false);
    expect(onSnapshot).not.toHaveBeenCalled();
});
