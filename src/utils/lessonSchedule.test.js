import { incrementLessonNumber, lessonScheduleStart } from './lessonSchedule';

const classroom = { key: 'django', startHocPhan: '7' };
const lesson = (hocPhan, buoi, classId = 'django') => ({ hocPhan, buoi, classId });

test('starts a new class at its configured module and accepts older string data', () => {
    expect(lessonScheduleStart(classroom, []).next).toEqual({ hocPhan: 7, buoi: 1 });
    expect(lessonScheduleStart(classroom, [lesson('7', '5')]).next).toEqual({ hocPhan: 7, buoi: 6 });
    expect(lessonScheduleStart({ key: 'old' }, []).next).toEqual({ hocPhan: 1, buoi: 1 });
});

test('does not continue numbering below the configured start or from another class', () => {
    const { lastLesson, next } = lessonScheduleStart(classroom, [lesson(1, 12), lesson(42, 1, 'other')]);
    expect(lastLesson).toMatchObject({ hocPhan: 1, buoi: 12 });
    expect(next).toEqual({ hocPhan: 7, buoi: 1 });
});

test('uses numeric ordering and advances after the twelfth lesson', () => {
    expect(lessonScheduleStart(classroom, [lesson('10', '12'), lesson('9', '12'), lesson('10', '2')]).next)
        .toEqual({ hocPhan: 11, buoi: 1 });
    expect(incrementLessonNumber(7, 12)).toEqual({ hocPhan: 8, buoi: 1 });
});
