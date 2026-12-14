export const examParts = ['mc', 'essay', 'code', 'file_upload', 'file_link', 'hkico'];
export function formatParts(format = '') {
    if (format === 'hkico') return ['hkico'];
    return examParts.filter(p => p !== 'hkico' && (p.startsWith('file_') ? format.includes(p) : format.split('_').includes(p)));
}
export function allowsExternalWork(exam) { return formatParts(exam?.examFormat).some(p => p.startsWith('file_')); }
export function combineFormats(parts) {
    if (parts.includes('hkico')) return 'hkico';
    return examParts.filter(p => parts.includes(p)).join('_');
}
