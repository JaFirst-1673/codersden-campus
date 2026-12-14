import { REPORT_SESSIONS, finalCurriculum } from './reportSchedule';

test('only the final session generates reports and includes the whole module', () => {
    expect(REPORT_SESSIONS).toEqual([12]);
    const old = {stage1:{daHoc:'A'},stage2:{daHoc:'B'},stage3:{daHoc:'C'}};
    expect(finalCurriculum(old)).toBe('A\nB\nC');
    expect(finalCurriculum({...old,stage3:{daHoc:'ABC',fullModule:true}})).toBe('ABC');
});
