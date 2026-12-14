const lessonsPerModule = 12;

export function incrementLessonNumber(hocPhan, buoi) {
    return buoi >= lessonsPerModule ? { hocPhan: hocPhan + 1, buoi: 1 } : { hocPhan, buoi: buoi + 1 };
}

export function lessonScheduleStart(classroom, lessons) {
    const configuredStart = Number(classroom.startHocPhan);
    const firstModule = Number.isInteger(configuredStart) && configuredStart > 0 ? configuredStart : 1;
    let lastLesson = null;
    for (const candidate of lessons) {
        if (candidate.classId !== classroom.key) continue;
        const hocPhan = Number(candidate.hocPhan);
        const buoi = Number(candidate.buoi);
        if (!Number.isInteger(hocPhan) || hocPhan < 1 || !Number.isInteger(buoi) || buoi < 1) continue;
        if (!lastLesson || hocPhan > lastLesson.hocPhan || (hocPhan === lastLesson.hocPhan && buoi > lastLesson.buoi)) {
            lastLesson = { ...candidate, hocPhan, buoi };
        }
    }
    const next = lastLesson && lastLesson.hocPhan >= firstModule
        ? incrementLessonNumber(lastLesson.hocPhan, lastLesson.buoi)
        : { hocPhan: firstModule, buoi: 1 };
    return { lastLesson, next };
}
