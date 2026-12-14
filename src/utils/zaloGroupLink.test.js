import { normalizeZaloGroupLink } from './zaloGroupLink';
const scriptScheme = 'javascript';

test('normalizes a Zalo group invite and preserves its query parameters', () => {
    expect(normalizeZaloGroupLink(' zalo.me/g/AbC123 ')).toBe('https://zalo.me/g/AbC123');
    expect(normalizeZaloGroupLink('https://zalo.me/g/AbC123-xy/?src=invite')).toBe('https://zalo.me/g/AbC123-xy/?src=invite');
});

test.each([
    '', 'http://zalo.me/g/team', 'https://zalo.me', 'https://zalo.me/g/', 'https://zalo.me/0900000000',
    'https://zalo.me.example.com/g/team', 'https://zalo.me@evil.example/g/team', 'https://evil@zalo.me/g/team',
    'https://zalo.me/g/team/extra', `${scriptScheme}:alert(1)`,
])('hides links outside the accepted group format: %s', value => {
    expect(normalizeZaloGroupLink(value)).toBe('');
});
