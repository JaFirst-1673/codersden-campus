export function memberScore(sub, sid) {
    if (sub?.isPublished !== true) return null;
    const score = sub.memberAllocations?.find(item => item.studentId === sid)?.score ?? sub.teacherScoreTotal;
    return Number.isFinite(score) ? Math.round((score + 1e-10) * 100) / 100 : null;
}

export function projectGrades(projects, submissions) {
    const byId = new Map(projects.map(project => [project.key, project]));
    const modules = new Map();
    for (const sub of submissions) {
        const project = byId.get(sub.projectId);
        const hp = Number(project?.hocPhan);
        if (!(hp > 0)) continue;
        if (sub.isPublished !== true) continue;
        for (const sid of sub.memberIds || []) {
            const personal = sub.memberAllocations?.find(item => item.studentId === sid)?.score;
            const score = memberScore(sub, sid);
            if (!Number.isFinite(score)) continue;

            if (!modules.has(hp)) modules.set(hp, new Map());
            const grades = modules.get(hp);
            grades.set(sid, {
                score,
                source: personal != null ? 'Điểm đã chia' : project.type === 'GROUP' ? 'Điểm nhóm' : 'Điểm cá nhân',
            });
        }
    }
    return modules;
}

// A scheduled or ungraded project must never be mistaken for a missing category.
export function projectScore(state, hp, sid) {
    const score = state.grades.get(hp)?.get(sid)?.score;
    if (score != null) return score;
    const project = state.projects?.find(p => Number(p.hocPhan) === hp);
    return missingProjectScore(project, state.submissions, sid);
}

export function missingProjectScore(project, submissions, sid) {
    if (!project || project.status !== 'completed' || !project.publishedAt) return null;
    const deadline = project.deadline;
    const close = deadline?.toMillis?.() ?? (typeof deadline === 'number' ? deadline : Date.parse(deadline));
    if (Number.isFinite(close) && Date.now() < close) return null;
    if (submissions.some(s => s.projectId === (project.key ?? project.id) && s.memberIds?.includes(sid))) return null;
    if (project.type === 'GROUP' && !project.groups?.some(g => g.memberIds?.includes(sid))) return null;
    return 0;
}
