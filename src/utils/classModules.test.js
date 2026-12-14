import { classModules, inCurrentModule, moduleLabel } from './classModules';

const a = { classId: 'A', status: 'completed', hocPhan: 8 };
const b = { classId: 'B', status: 'completed', hocPhan: '2' };
test('current work follows each class independently of interleaving', () => {
    for (const lessons of [[a, b], [b, a]]) {
        const modules = classModules(lessons, new Set());
        expect(moduleLabel(modules)).toBe('2, 8');
        expect([a, b, { ...a, hocPhan: 2 }].filter(work => inCurrentModule(work, modules))).toEqual([a, b]);
    }
});
test('missing lessons, practice classes and direct assignments remain visible', () => {
    const modules = classModules([a], new Set(['A']));
    expect(modules.size).toBe(0);
    for (const row of [a, b, { hocPhan: 7 }]) expect(inCurrentModule(row, modules)).toBe(true);
});
test('last completion takes precedence over upcoming lessons for that class', () => {
    const modules = classModules([{ ...a, hocPhan: 7 }, a, { ...a, status: 'scheduled', hocPhan: 9 },
        { ...b, status: 'scheduled', startHocPhan: 3 }], new Set());
    expect(moduleLabel(modules)).toBe('3, 8');
});
