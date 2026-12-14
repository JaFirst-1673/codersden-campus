import { orderTs10Papers } from './ts10Catalog';

test('sorts both copies of numbered archive papers by number and preserves other work order', () => {
    const hcm = { title: 'Đề số 4 - Sở GD&ĐT Hồ Chí Minh - Năm 2024 - 2025' };
    const ptnk = { title: 'Đề số 10 - Phổ thông Năng khiếu - Năm 2023 - 2024' };
    const duplicate = { ...hcm, classId: 'second-class' };
    const illustration = { title: 'Đề số 15 - Phổ thông Năng khiếu - Năm 2026 - 2027 (Minh họa)' };
    const regular = [{ title: 'Bài mới' }, { title: 'Đề số 1 - bài tập thường' }];
    const source = [regular[0], ptnk, hcm, illustration, duplicate, regular[1]];

    expect(orderTs10Papers(source)).toEqual([hcm, duplicate, ptnk, illustration, ...regular]);
    expect(source[0]).toBe(regular[0]);
});
