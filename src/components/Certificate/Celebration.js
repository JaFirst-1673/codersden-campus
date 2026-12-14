import MedalSky from './MedalSky';
import React, { useState, useEffect, useRef } from 'react';
import { Modal } from 'antd';
import { Art, Preview, label, dateOf, types } from './AwardArt';
import './celebration.css';

const themes = {
  completion: ['✦', '#1464f1', 523],
  excellent: ['★', '#925214', 659],
  course: ['◆', '#304b9a', 587],
  pcap_module: ['{}', '#037c73', 440],
  project: ['✧', '#b44526', 494],
  contest: ['✶', '#a11c57', 698],
  custom: ['✦', '#6244ba', 554],
};
function Score({ value }) {
  const [score, set] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      set(value);
      return;
    }
    let frame;
    const start = performance.now() + 600;
    function tick(now) {
      const t = Math.min(1, Math.max(0, (now - start) / 1100));
      set(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return score.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
}
function useChime(demo) {
  const [enabled, set] = useState(() => {
    try {
      return localStorage.getItem('campus.awardSound') === 'on';
    } catch {
      return false;
    }
  });
  const audio = useRef();
  function mute() {
    audio.current?.close().catch(() => {});
    audio.current = null;
  }
  function ring(freq) {
    mute();
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      audio.current = ctx;
      ctx.resume().catch(() => {
        if (audio.current === ctx) set(false);
      });
      [0.75, 1, 1.26, 1.5, 2, 2.52, 3].forEach((factor, i) => {
        const osc = ctx.createOscillator(),
          gain = ctx.createGain(),
          t = ctx.currentTime + [0, 0.16, 0.32, 0.56, 0.68, 0.8, 1.05][i];
        osc.frequency.value = freq * factor;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.055, t + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 1);
        if (i === 6)
          osc.onended = () => {
            if (audio.current === ctx) mute();
          };
      });
    } catch {
      mute();
      set(false);
    }
  }
  useEffect(() => () => mute(), []);
  function toggle() {
    if (enabled) mute();
    try {
      if (!demo) localStorage.setItem('campus.awardSound', enabled ? 'off' : 'on');
    } catch {}
    set(!enabled);
  }
  return { enabled, toggle, ring, mute };
}
export default function Celebration({ c, close }) {
  const [preview, view] = useState(false);
  const kind = c.category || c.type,
    [symbol, color, pitch] = themes[kind] || themes.completion;
  const title = c.customTitle || c.design?.titles?.[kind] || types[kind]?.[0] || 'Ghi nhận thành tích';
  const stats = c.celebrationStats;
  const [phase, change] = useState('medal');
  const [started, start] = useState(0);
  const { enabled, toggle, ring, mute } = useChime(c.demo);
  const timer = useRef(),
    action = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    action.current?.focus({ preventScroll: true });
  }, [phase]);
  const revealed = phase === 'card';
  function unlock() {
    if (phase !== 'medal') return;
    if (enabled) ring(pitch);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      change('card');
      return;
    }
    start(performance.now());
    change('opening');
    timer.current = setTimeout(() => change('card'), 800);
  }
  function replay() {
    mute();
    start(0);
    change('medal');
  }
  if (preview) return <Preview c={c} close={close} />;
  return (
    <>
      <MedalSky started={started} />
      <Modal
        open
        centered
        width={990}
        footer={null}
        onCancel={close}
        className={revealed ? 'celebrate-modal' : 'celebrate-modal denMedalModal'}
        aria-label="Chúc mừng nhận chứng chỉ"
      >
        {!revealed ? (
          <div className={'denMedal' + (phase === 'opening' ? ' go' : '')}>
            <div>
              <span>CODER’S DEN &nbsp; / &nbsp; {c.demo ? 'BẢN MẪU' : 'CAMPUS'}</span>
              <div className="seal" aria-hidden="true">
                <div className="orbit" />
                <div className="orbit second" />
                <div className="coin">
                  <img alt="" src="/brand/logo-symbol.svg" />
                </div>
              </div>
              <h2>{c.studentName ? c.studentName + ' ơi, em làm được rồi!' : 'Em làm được rồi!'}</h2>
              <p>{title}</p>
              {c.demo && (
                <small className="awardDemoNote">Dữ liệu minh họa · Không cấp chứng chỉ hay gửi thông báo</small>
              )}
              <button ref={action} className="unlock" disabled={phase === 'opening'} onClick={unlock}>
                Mở chứng chỉ &nbsp; ✦
              </button>
              <button className="music" disabled={phase === 'opening'} aria-pressed={enabled} onClick={toggle}>
                {enabled ? '♫ Âm thanh đang bật · Tắt' : '♫ Bật âm thanh'}
              </button>
            </div>
          </div>
        ) : (
          <div className="denCheers" style={{ '--hue': color }}>
            <article>
              <header>
                <img src="/brand/logo-horizontal.png" alt="Coder’s Den" />
                <span>{c.demo ? 'BẢN MẪU' : 'CAMPUS'}</span>
              </header>
              <h1>
                Chúc mừng em,
                <br />
                <b>{c.studentName}!</b>
              </h1>
              <p>
                Em đã nhận chứng chỉ <strong>{title}</strong>
                {c.hocPhan ? ' · Học phần ' + c.hocPhan : ''}
                {label(c) && (
                  <>
                    <br />
                    {label(c)}
                  </>
                )}
              </p>
              {stats ? (
                <section>
                  <div>
                    <b>
                      <Score value={stats.score} />
                      /10
                    </b>
                    <span>Điểm tổng kết</span>
                  </div>
                  <div>
                    <b>{stats.attendance}/12</b>
                    <span>Buổi tham gia</span>
                  </div>
                  {stats.work != null && (
                    <div>
                      <b>{stats.work}%</b>
                      <span>Bài tập đã nộp</span>
                    </div>
                  )}
                </section>
              ) : (
                <p>
                  Ngày cấp <strong>{dateOf(c.issuedAt)}</strong>
                </p>
              )}
              <blockquote>
                Mỗi lần em kiên trì sửa một lỗi hay thử một cách giải mới, em lại tiến bộ thêm một chút. Hãy tiếp
                tục khám phá nhé!<b>Cộng đồng Coder’s Den</b>
              </blockquote>
              <div className="controls">
                <button
                  ref={action}
                  className="view"
                  onClick={() => {
                    mute();
                    view(true);
                  }}
                >
                  Xem chứng chỉ <span>→</span>
                </button>
                <button className="sound" onClick={replay}>
                  ↻ Xem lại hiệu ứng
                </button>
              </div>
            </article>
            <aside>
              <div className="scene">
                <img className="dog" alt="" src="/brand/artwork/mascot-420.png" />
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <i
                    aria-hidden
                    key={i}
                    style={{
                      left: (i % 2 ? 79 : 7) + (i % 3) * 4 + '%',
                      top: 5 + Math.floor(i / 2) * 15 + '%',
                      animationDelay: i * 0.25 + 's',
                    }}
                  >
                    {symbol}
                  </i>
                ))}
                {c.awardVersion ? (
                  <button
                    className="paper"
                    onClick={() => {
                      mute();
                      view(true);
                    }}
                    aria-label="Mở bản xem trước"
                  >
                    <Art c={c} />
                  </button>
                ) : (
                  <strong className="legacy">{title}</strong>
                )}
              </div>
            </aside>
          </div>
        )}
      </Modal>
    </>
  );
}
