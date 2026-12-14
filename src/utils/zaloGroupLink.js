export function normalizeZaloGroupLink(value) {
    const link = typeof value === 'string' ? value.trim() : '';
    if (!link || link.length > 500 || /\s/.test(link)) return '';

    try {
        const url = new URL(/^zalo\.me\//i.test(link) ? `https://${link}` : link);
        if (url.origin !== 'https://zalo.me' || url.username || url.password || !/^\/g\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return '';
        return url.href;
    } catch {
        return '';
    }
}
