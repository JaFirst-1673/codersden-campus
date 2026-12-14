const keyFor = id => 'codersden:assignment-draft:' + id;
// JSON keeps the assignment/attempt boundary unambiguous. Each editor owns one slot,
// including when the browser duplicates a tab (and copies its sessionStorage).
const prefix = id => 'codersden:editor:' + JSON.stringify(id) + ':';
const slot = (id, owner) => owner ? prefix(id) + owner : keyFor(id);

function readSlot(id, owner) {
    try {
        const draft = JSON.parse(localStorage.getItem(slot(id, owner)));
        return Number.isFinite(draft?.savedAt) && draft.answers && typeof draft.answers === 'object'
            ? { ...draft, owner } : null;
    } catch {
        return null;
    }
}

export function readAssignmentDrafts(id) {
    const copies = [readSlot(id, '')];
    const start = prefix(id);
    try {
        for (let index = 0; index < localStorage.length; index++) {
            const key = localStorage.key(index);
            if (key?.startsWith(start)) copies.push(readSlot(id, key.slice(start.length)));
        }
    } catch {
        // Storage may be unavailable in private browsing.
    }
    return copies.filter(Boolean).sort((a, b) => b.savedAt - a.savedAt);
}

export function readAssignmentDraft(id) {
    return readAssignmentDrafts(id)[0] || null;
}

export function writeAssignmentDraft(id, draft, owner = '') {
    try {
        localStorage.setItem(slot(id, owner), JSON.stringify(draft));
        return true;
    } catch {
        return false;
    }
}

export function sameDraftVersion(copy, expected) {
    return !!copy && !!expected && copy.owner === expected.owner && copy.savedAt === expected.savedAt &&
        copy.base === expected.base && JSON.stringify(copy.answers) === JSON.stringify(expected.answers);
}

export function clearAssignmentDraft(id, savedAt, owner = '', expected) {
    try {
        const current = readSlot(id, owner);
        if (current && current.savedAt === savedAt && (!expected || sameDraftVersion(current, expected))) {
            localStorage.removeItem(slot(id, owner));
        }
    } catch {
        // The cloud copy remains available if browser storage is disabled.
    }
}

export function assignmentDraftKey(workId, studentId, attempt = 1) {
    const id = workId + '_' + studentId;
    return attempt > 1 ? id + ':' + attempt : id;
}
