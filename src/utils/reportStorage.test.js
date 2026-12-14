import { firstReminder, cachedVotes } from './reportStorage';

afterEach(() => {
  jest.restoreAllMocks();
  localStorage.clear();
});

test.each([['getItem', 'SecurityError'], ['setItem', 'QuotaExceededError']])(
  'reminders survive %s failure', (method, name) => {
    jest.spyOn(Storage.prototype, method).mockImplementation(() => { throw new DOMException('Storage unavailable', name); });
    expect(firstReminder(name)).toBe(true);
    expect(firstReminder(name)).toBe(false);
    expect(cachedVotes('other')).toEqual(new Set());
  }
);

test('uses persisted reminders and valid vote lists', () => {
  localStorage.setItem('done', '1');
  expect(firstReminder('done')).toBe(false);
  expect(firstReminder('new')).toBe(true);
  expect(localStorage.getItem('new')).toBe('1');
  localStorage.setItem('list', '["item"]');
  expect(cachedVotes('list')).toEqual(new Set(['item']));
});

test.each(['{', 'null', '{}', '"bad"'])('ignores invalid cached votes %s', raw => {
  localStorage.setItem('list', raw);
  expect(cachedVotes('list')).toEqual(new Set());
});
