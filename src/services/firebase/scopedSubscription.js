import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebaseConfig';

// Keep query results local to the mounted consumer; no unbounded global cache.
// Split Firestore `in` queries and release every listener on cleanup.
export function subscribeIn(collectionName, field, values, onData, onError = console.error, batchSize = 30) {
  const ids = [...new Set(values.filter(value => typeof value === 'string' && value))].sort();
  if (!ids.length) { onData([]); return () => {}; }
  const lifetime = new AbortController();
  const batches = new Map();
  const stops = [];
  for (let i = 0; i < ids.length; i += batchSize) {
    const batch = i;
    const filter = batchSize === 1 ? where(field, '==', ids[i]) : where(field, 'in', ids.slice(i, i + batchSize));
    stops.push(onSnapshot(query(collection(db, collectionName), filter), snapshot => {
      if (lifetime.signal.aborted) return;
      batches.set(batch, snapshot.docs.map(d => ({ ...d.data(), key: d.id, uid: d.id })));
      if (batches.size === Math.ceil(ids.length / batchSize)) onData([...batches.values()].flat());
    }, error => { if (!lifetime.signal.aborted) onError(error); }));
  }
  return () => { lifetime.abort(); stops.forEach(stop => stop()); batches.clear(); };
}
