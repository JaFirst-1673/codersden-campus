import { preflightPassed } from './ExamPreflight';
test('requires received frames from the current peer and a fresh confirmation', () => {
    const screen = { status: 'live', peerId: 'current' };
    expect(preflightPassed(screen, { health: { peerId: 'current', state: 'receiving', updatedAt: Date.now() } })).toBe(true);
    expect(preflightPassed(screen, { health: { peerId: 'old', state: 'receiving', updatedAt: Date.now() } })).toBe(false);
    expect(preflightPassed(screen, { health: { peerId: 'current', state: 'receiving', updatedAt: Date.now() - 60000 } })).toBe(false);
    expect(preflightPassed(screen, { health: { peerId: 'current', state: 'waiting', updatedAt: Date.now() } })).toBe(false);
});
