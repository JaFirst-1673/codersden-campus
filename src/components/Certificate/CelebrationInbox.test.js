import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CelebrationInbox from './CelebrationInbox';
import { desk } from './AwardArt';

jest.mock('../../firebaseConfig', () => ({ db: {} }));
jest.mock('./AwardArt', () => ({ desk: jest.fn() }));
jest.mock('./Celebration', () => ({ c, close }) => <button onClick={close}>{c.certCode}</button>);
jest.mock('firebase/firestore', () => ({
  doc: (_, __, code) => code,
  onSnapshot: (code, _, next) => {
    next({
      metadata: { fromCache: false },
      data: () => ({ studentId: 's', status: code === 'bad' ? 'revoked' : 'active', celebrationNotice: code }),
    });
    return () => {};
  },
}));
const notice = (key) => ({
  key,
  certCode: key,
  type: 'certificate',
  receiverId: 's',
  isRead: false,
  celebratedAt: 123,
});
const inbox = (items) => <CelebrationInbox uid="s" items={items} />;
beforeEach(() => desk.mockImplementation(async (_, data) => ({ ok: true, code: data.code || 'legacy' })));
test('dismissal is scoped to this page, read status persists across reloads', async () => {
  const item = notice('one');
  const { rerender: firstRerender, unmount: firstUnmount } = render(inbox([item]));
  fireEvent.click(await screen.findByText('one'));
  firstRerender(inbox([{ ...item }]));
  expect(screen.queryByText('one')).toBeNull();
  firstUnmount();
  const { rerender: nextRerender, unmount: nextUnmount } = render(inbox([item]));
  await screen.findByText('one');
  nextRerender(inbox([{ ...item, isRead: true }]));
  expect(screen.queryByText('one')).toBeNull();
  nextUnmount();
  render(inbox([{ ...item, isRead: true }]));
  expect(desk).toHaveBeenCalledTimes(2);
});
test('queues only unread, active awards for the signed-in student, including resolved legacy notices', async () => {
  const items = [
    { ...notice('foreign'), receiverId: 'other' },
    notice('bad'),
    notice('a'),
    { ...notice('old'), certCode: undefined },
  ];
  const view = render(inbox(items));
  fireEvent.click(await screen.findByText('a'));
  await screen.findByText('legacy');
  view.rerender(inbox([]));
  await waitFor(() => expect(screen.queryByRole('button')).toBeNull());
  expect(desk.mock.calls.map(([, data]) => data.notificationId)).toEqual(['bad', 'a', 'old']);
});
