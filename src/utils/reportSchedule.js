export const REPORT_SESSIONS = [12];

export function finalCurriculum(data) {
    if (data?.stage3?.fullModule) return data.stage3.daHoc || '';
    return [...new Set([data?.stage1?.daHoc, data?.stage2?.daHoc, data?.stage3?.daHoc].filter(Boolean))].join('\n');
}
