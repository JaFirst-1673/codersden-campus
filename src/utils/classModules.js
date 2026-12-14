import { actionableAssignment } from './learnerWorkStatus';

// Lessons arrive in chronological order from useLearnerLessons.
export function classModules(lessons, practice) {
    const modules = new Map();
    for (const lesson of lessons) {
        const id = lesson.classId;
        if (!id || practice.has(id)) continue;
        if (lesson.status === 'completed' && lesson.hocPhan) modules.set(id, lesson.hocPhan);
        else if (!modules.has(id) && (lesson.startHocPhan || lesson.hocPhan)) {
            modules.set(id, lesson.startHocPhan || lesson.hocPhan);
        }
    }
    return modules;
}

export function inCurrentModule(item, modules) {
    const current = modules?.get(item.classId);
    return !current || !item.hocPhan || String(item.hocPhan) === String(current);
}

export function moduleLabel(modules) {
    return [...new Set([...modules.values()].map(String))].sort((a, b) => Number(a) - Number(b)).join(', ');
}

export function currentAssignment(item, result, modules, now) {
    return inCurrentModule(item, modules) || (['draft', 'returned'].includes(result?.status)
        && actionableAssignment(item, result, now));
}
