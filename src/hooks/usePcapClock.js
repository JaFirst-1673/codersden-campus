import { useEffect, useRef } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';

// Measure foreground intervals. Never send input content, pointer coordinates or key values.
export default function usePcapClock(uid, kind, question) {
  const elapsed = useRef(0);
  const sample = useRef(() => {});
  useEffect(() => {
    elapsed.current = 0;
    if (!uid || !kind) return;
    const send = httpsCallable(getFunctions(), 'pcapLearnerView', { timeout: 12000 });
    let denied = false,
      last = performance.now(),
      touched = last,
      active = !document.hidden && document.hasFocus(),
      pending = 0;
    function flush() {
      const ms = Math.min(Math.floor(pending), 30000);
      if (denied || !ms) return;
      pending -= ms;
      const token = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
      send({ mode: 'studyPulse', kind, ms, token }).catch((error) => {
        if (error?.code === 'functions/permission-denied') denied = true;
        /* Offline intervals stay unreported. */
      });
    }
    function tick() {
      const now = performance.now();
      if (active && now - last < 10000) {
        const delta = Math.max(0, Math.min(now, touched + 90000) - last);
        elapsed.current += delta;
        pending += delta;
      }
      last = now;
      if (pending >= 29000) flush();
    }
    sample.current = tick;
    function focus() {
      tick();
      active = !document.hidden && document.hasFocus();
      if (active) touched = last;
      else flush();
    }
    function pause() {
      tick();
      active = false;
      flush();
    }
    function interact() {
      tick();
      if (active) touched = last;
    }
    const inputs = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'];
    inputs.forEach((event) => window.addEventListener(event, interact, true));
    window.addEventListener('focus', focus);
    window.addEventListener('blur', pause);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', focus);
    document.addEventListener('visibilitychange', focus);
    const timer = setInterval(tick, 1000);
    return () => {
      clearInterval(timer);
      pause();
      sample.current = () => {};
      inputs.forEach((event) => window.removeEventListener(event, interact, true));
      window.removeEventListener('focus', focus);
      window.removeEventListener('blur', pause);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', focus);
      document.removeEventListener('visibilitychange', focus);
    };
  }, [uid, kind]);
  useEffect(() => {
    sample.current();
    elapsed.current = 0;
  }, [question]);
  return () => {
    sample.current();
    return Math.round(elapsed.current / 1000);
  };
}
