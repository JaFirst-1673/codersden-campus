import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Result, Spin, Button } from 'antd';
import { dateOf, label, types, disclaimer } from '../components/Certificate/AwardArt';
export default function PublicCertPage() {
  const { certCode } = useParams(),
    [state, set] = useState();
  useEffect(() => {
    let live = true;
    httpsCallable(
      getFunctions(),
      'verifyCertificate',
    )({ code: certCode })
      .then(({ data }) => live && set({ certCode, data }))
      .catch(() => live && set({ certCode, error: true }));
    return () => {
      live = false;
    };
  }, [certCode]);
  const c = state?.data;
  return (
    <main className="awards awardVerify">
      <section className="awardPanel">
        <img src="/brand/logo-horizontal.png" width="172" alt="Coder’s Den" />
        {state?.certCode !== certCode ? (
          <Spin />
        ) : state.error ? (
          <Result
            status="warning"
            title="Chưa thể xác minh"
            extra={<Button onClick={() => window.location.reload()}>Thử lại</Button>}
          />
        ) : !c ? (
          <Result status="warning" title="Không tìm thấy chứng chỉ" />
        ) : c.status !== 'active' ? (
          <Result status="error" title="Chứng chỉ không còn hiệu lực" subTitle={certCode} />
        ) : (
          <>
            <Result status="success" title="Chứng chỉ còn hiệu lực" subTitle={certCode} />
            <h2>{c.customTitle || types[c.category || c.type]?.[0]}</h2>
            <h1>{c.studentName}</h1>
            <h3>{label(c)}</h3>
            <p>{c.skills}</p>
            <p>
              {c.issuer || 'Coder’s Den'} · Cấp ngày {dateOf(c.issuedAt)}
            </p>
          </>
        )}
        <p>{disclaimer}</p>
      </section>
    </main>
  );
}
