import React, { useState, useEffect } from 'react';
import { Button } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import { BookOutlined, InfoCircleOutlined, UnorderedListOutlined } from '../theme/outlinedIcons';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { PCAP_MODULES } from '../utils/learningObjectives';
import PcapModuleIcon from '../components/PcapModuleIcon';
import PcapReader, { PcapReaderOutline } from '../components/PcapReader';
import PcapRichContent from '../components/PcapRichContent';
import PageState from '../components/common/PageState';
import '../styles/pcapLearning.css';

export default function PCAPModuleDocPage({ activeModule, onSelectModule, controls }) {
  const [state, setState] = useState({ module: null });
  const [retry, setRetry] = useState(0);
  const module = PCAP_MODULES.find(item => item.module === activeModule) || PCAP_MODULES[0];
  const loading = state.module !== module.module;
  const theory = loading ? null : state.theory;
  const { error } = state;
  const sections = (Array.isArray(theory?.sections) ? theory.sections : []).map((section, index) => ({
    ...section, id: `pcap-doc-${section.id || `${module.module}-${index + 1}`}`,
    title: section.title?.trim() || `Phần ${index + 1}`,
  }));
  const weight = String(theory?.weight || module.weight).trim();
  const weightLabel = /^\d+(?:[.,]\d+)?$/.test(weight) ? `${weight}%` : weight;
  const hasContent = Boolean(theory?.intro?.trim() || theory?.update2026?.trim() || sections.length);

  useEffect(() => {
    const id = module.module;
    setState({ module: null });
    return onSnapshot(query(collection(db, 'pcap_module_docs'), where('module', '==', id)),
      snapshot => {
        const docs = snapshot.docs;
        const published = docs.find(item => item.id === `module-${id}`) || docs[0];
        setState({ module: id, theory: published?.data() });
      },
      () => setState({ module: id, error: true }));
  }, [module.module, retry]);

  const navigation = (
    <nav className="pcap-reader-nav" aria-label="Các học phần PCAP">
      <span className="pcap-reader-index-title"><UnorderedListOutlined aria-hidden="true" /> Học phần</span>
      <div className="pcap-reader-index-list">
        {PCAP_MODULES.map(item => (
          <button data-pcap-module={item.module} key={item.module} type="button" aria-pressed={item.module === module.module}
            onClick={() => onSelectModule(item.module)}>
            <PcapModuleIcon module={item.module} />
            <span>{item.titleVi}</span>
          </button>
        ))}
      </div>
      <label className="pcap-reader-menu">
        Học phần
        <select aria-label="Chọn học phần" value={module.module} onChange={event => onSelectModule(Number(event.target.value))}>
          {PCAP_MODULES.map(item => <option key={item.module} value={item.module}>{item.module}. {item.titleVi}</option>)}
        </select>
      </label>
    </nav>
  );

  return (
    <PcapReader module={module.module} entry={module.module} ready={!loading && !error}
      headingId="pcap-module-doc-title" title={theory?.subtitle?.trim() || theory?.title?.trim() || module.titleVi}
      label={`Học phần ${module.module} · ${weightLabel} đề thi${theory?.examItems ? ` · ${theory.examItems} câu` : ''}`}
      controls={controls} navigation={navigation}
      previous={{ label: 'Học phần trước', action: module.module > 1 ? () => onSelectModule(module.module - 1) : undefined }}
      next={{ label: 'Học phần tiếp theo', action: module.module < PCAP_MODULES.length ? () => onSelectModule(module.module + 1) : undefined }}>
      {loading ? <PageState title="Đang tải tài liệu" busy />
        : error ? <PageState title="Chưa tải được tài liệu" description="Kiểm tra kết nối rồi thử lại." error
          actions={<Button onClick={() => setRetry(value => value + 1)}>Thử lại</Button>} />
        : !hasContent ? <PageState icon={<BookOutlined />} title="Học phần này chưa có tài liệu"
          description="Bạn có thể chọn học phần khác hoặc xem tài liệu theo mục tiêu." />
        : <>
          {theory.intro && <div className="pcap-document-lead"><PcapRichContent value={theory.intro} /></div>}
          <PcapReaderOutline key={module.module} title="Mục lục học phần" sections={sections} />
          {sections.map(section => (
            <section className="pcap-reader-section" key={section.id} id={section.id}>
              <h3>{section.title}</h3>
              <PcapRichContent value={section.contentHtml} />
            </section>
          ))}
          {theory.update2026 && <details className="pcap-reader-note">
            <summary><InfoCircleOutlined aria-hidden="true" /> Ghi chú của tài liệu <DownOutlined className="pcap-chevron" aria-hidden="true" /></summary>
            <PcapRichContent value={theory.update2026} />
          </details>}
        </>}
    </PcapReader>
  );
}
