import Celebration from '../components/Certificate/Celebration';
import { AwardCriteria } from '../components/Certificate/AwardCriteria';
import { types } from '../components/Certificate/AwardArt';
import React, { useEffect, useState } from 'react';
import { Alert, App, Button, Empty, Switch, Spin } from 'antd';

import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { useAuth } from '../context/UserContext';
import { desk, Gallery, Preview, disclaimer } from '../components/Certificate/AwardArt';
export default function MyCertificatesPage() {
  const { userData, hasRole } = useAuth(),
    { message } = App.useApp();
  const student = hasRole('student'),
    uid = student ? userData?.auth?.uid || userData?.uid : userData?.firestore?.studentId;
  const [state, set] = useState(),
    [cfg, criteria] = useState(),
    [replay, play] = useState(),
    [current, open] = useState(),
    [busy, lock] = useState(false);
  useEffect(() => {
    let live = true;
    open(null);
    play(null);
    desk('criteria')
      .then((v) => live && criteria(v))
      .catch(() => live && criteria(false));
    const off =
      uid &&
      onSnapshot(
        query(collection(db, 'certificates'), where('studentId', '==', uid)),
        (s) =>
          set({
            uid,
            rows: s.docs
              .map((x) => ({ ...x.data(), certCode: x.id }))
              .sort((a, b) => b.issuedAt?.seconds - a.issuedAt?.seconds),
          }),
        () => set({ uid, error: true }),
      );
    return () => {
      live = false;
      off?.();
    };
  }, [uid]);
  const share = async (c, enabled) => {
    lock(true);
    try {
      await desk('portfolio', { code: c.certCode, enabled });
      message.success(enabled ? 'Chứng chỉ sẽ xuất hiện trên Portfolio đã công bố.' : 'Đã ẩn khỏi Portfolio.');
    } catch (e) {
      message.error(e.message);
    } finally {
      lock(false);
    }
  };
  const rows = state?.uid === uid ? state?.rows : null;
  const opened = React.useRef('');
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('award');
    if (!student || !code || !rows || opened.current === uid + code) return;
    opened.current = uid + code;
    const item = rows.find((c) => c.certCode === code && c.status === 'active');
    if (item) open(item);
    else message.warning('Chứng chỉ chưa khả dụng cho tài khoản này.');
  }, [student, rows, uid, message]);
  const award = student && rows?.find((c) => c.certCode === replay && c.status === 'active');
  return (
    <main className="awards">
      <header className="awardHero">
        <div>
          <b>CODER’S DEN &nbsp; / &nbsp; CAMPUS</b>
          <h1>{student ? 'Chứng chỉ của tôi' : 'Chứng chỉ của con'}</h1>
          <span>{rows?.filter((c) => c.status === 'active').length ?? '—'} chứng chỉ đang có hiệu lực</span>
        </div>
        <img alt="" src="/brand/artwork/mascot-420.png" />
      </header>
      <section className="awardPanel">
        <h2>Điều kiện nhận chứng chỉ</h2>
        <p>
          Học viên cần đạt kết quả học tập tốt và được Coder’s Den xét duyệt. Tham gia đủ buổi là một phần trong
          các tiêu chí xét cấp.
        </p>
        {cfg ? (
          <div className="awardGrid">
            {[...Object.keys(types), 'custom'].map((k) => (
              <section className="awardPanel" key={k}>
                <h3>{types[k]?.[0] || 'Chứng chỉ tùy chỉnh'}</h3>
                <AwardCriteria kind={k} cfg={cfg} />
              </section>
            ))}
          </div>
        ) : cfg === false ? (
          <Alert type="warning" message="Chưa tải được ngưỡng xét cấp. Hãy tải lại trang." />
        ) : (
          <Spin />
        )}
        <Alert type="info" showIcon message={disclaimer} />
      </section>
      {!uid || (state?.uid === uid && state?.error) ? (
        <Alert type="error" message="Chưa tải được chứng chỉ. Vui lòng kiểm tra liên kết tài khoản." />
      ) : !rows ? (
        <Spin />
      ) : rows.length ? (
        <Gallery
          rows={rows}
          open={open}
          actions={(c) =>
            student &&
            c.status === 'active' && (
              <>
                <Button onClick={() => play(c.certCode)}>Xem lại lời chúc</Button>
                <label>
                  <Switch size="small" disabled={busy} checked={!!c.showPortfolio} onChange={(v) => share(c, v)} />{' '}
                  Hiện trên Portfolio công khai
                </label>
              </>
            )
          }
        />
      ) : (
        <section className="awardPanel">
          <Empty description="Chưa có chứng chỉ được cấp" />
        </section>
      )}
      {award && <Celebration c={award} close={() => play(null)} />}
      <Preview c={current?.studentId === uid ? current : null} close={() => open(null)} />
    </main>
  );
}
