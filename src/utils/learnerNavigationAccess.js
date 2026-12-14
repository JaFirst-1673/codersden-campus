const classLearningPaths = new Set(['/syllabus', '/learning-materials', '/projects']);
const pcapPaths = new Set(['/pcap', '/pcap-theory', '/pcap-practice']);

export function learnerNavigationAccess(roles, classes) {
    const learner = roles.some(role => role === 'student' || role === 'parent')
        && !roles.some(role => ['admin', 'teacher', 'coordinator'].includes(role));
    const learningClasses = classes.filter(classroom => classroom.attendanceRequired !== false);
    const hasPathway = learningClasses.some(classroom =>
        String(classroom.type || classroom.batchType || '').trim().toLowerCase() === 'pathway');
    return path => !learner || (
        (!classLearningPaths.has(path) || learningClasses.length > 0)
        && (!pcapPaths.has(path) || hasPathway)
    );
}
