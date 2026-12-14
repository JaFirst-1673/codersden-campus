const archiveTitle = /^Đề số (\d+) - (?:Sở GD&ĐT Hồ Chí Minh|Phổ thông Năng khiếu) - Năm \d{4} - \d{4}(?: \(Minh họa\))?$/u;

export function orderTs10Papers(items, getTitle = item => item.title) {
    const archive = [];
    const other = [];
    for (const item of items) {
        const match = archiveTitle.exec(getTitle(item) || '');
        if (match) archive.push({ item, number: Number(match[1]) });
        else other.push(item);
    }
    return [...archive.sort((left, right) => left.number - right.number).map(({ item }) => item), ...other];
}
