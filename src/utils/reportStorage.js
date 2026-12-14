// These markers are only UI hints. Storage may be blocked or full.
const seen = new Set();

export function firstReminder(key) {
  if (seen.has(key)) return false;
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, '1');
  } catch {
    seen.add(key);
  }
  return true;
}

export function cachedVotes(key) {
  try {
    const votes = JSON.parse(localStorage.getItem(key));
    return new Set(Array.isArray(votes) ? votes : []);
  } catch {
    return new Set();
  }
}
