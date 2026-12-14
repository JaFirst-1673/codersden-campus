import React, { useState, useEffect } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { desk } from './AwardArt';
import Celebration from './Celebration';

export default function CelebrationInbox({ uid, items }) {
  // Keep dismissals in this page only. A reload starts with an empty queue.
  const [handled, skip] = useState([]);
  const [current, select] = useState(null);
  const [award, show] = useState(null);
  const unread = items.filter(
    (n) => n.receiverId === uid && n.type === 'certificate' && !n.isRead && !handled.includes(n.key),
  );
  const pending = unread.find((n) => n.key === current) || unread[0];
  const key = pending?.key,
    code = pending?.certCode;
  useEffect(() => {
    if (!key) return;
    select(key);
    let live = true,
      stop;
    function finish() {
      if (live) skip((old) => [...old, key]);
    }
    desk('claimCelebration', { notificationId: key, ...(code ? { code } : {}) })
      .then((result) => {
        if (!live) return;
        const certCode = result.code || code;
        if (!result.ok || !certCode || (code && certCode !== code)) {
          finish();
          return;
        }
        stop = onSnapshot(
          doc(db, 'certificates', certCode),
          { includeMetadataChanges: true },
          (snap) => {
            if (snap.metadata.fromCache || !live) return;
            const c = snap.data();
            if (c?.studentId !== uid || c.status !== 'active' || (code && c.celebrationNotice !== key)) {
              finish();
              return;
            }
            show({ key, c: { ...c, certCode } });
          },
          finish,
        );
      })
      .catch(finish);
    return () => {
      live = false;
      stop?.();
    };
  }, [uid, key, code]);
  return key && award?.key === key ? (
    <Celebration key={key} c={award.c} close={() => skip((old) => [...old, key])} />
  ) : null;
}
