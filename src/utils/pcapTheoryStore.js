// Theory is scoped to its mounted reader; importing this module never opens a listener.
import { useEffect, useState } from 'react';
import { collection, onSnapshot, doc } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { PCAP_LO_BY_MODULE } from './learningObjectives';
const MODULE_TITLES = {
  1: 'Modules & Packages',
  2: 'Exceptions',
  3: 'Strings',
  4: 'Object-Oriented Programming',
  5: 'Miscellaneous',
};

// NAV suy ra trực tiếp từ danh sách LO CHÍNH THỨC — luôn khớp với Ngân hàng
// câu hỏi / trang Luyện tập, không phải duy trì thủ công 1 danh sách riêng.
export const NAV = [1, 2, 3, 4, 5].map(m => ({
  module: m,
  title: `Module ${m} — ${MODULE_TITLES[m]}`,
  los: (PCAP_LO_BY_MODULE[m] || []).map(lo => lo.code),
}));

export function useTheory(code = null, enabled = true, refresh = 0) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    const ref = code ? doc(db, 'pcap_lo_theory', code) : collection(db, 'pcap_lo_theory');
    return onSnapshot(ref, snap => {
      const theory = {};
      if (code) { if (snap.exists()) theory[snap.id] = snap.data(); }
      else snap.docs.forEach(d => { theory[d.id] = d.data(); });
      setState({ code, refresh, theory, ready: true, error: null });
    }, error => setState({ code, refresh, theory: {}, ready: true, error: error.message }));
  }, [code, enabled, refresh]);
  return enabled && state?.code === code && state.refresh === refresh
    ? state
    : { theory: {}, ready: !enabled, error: null };
}
