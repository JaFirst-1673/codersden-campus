import React, { useId, useState } from 'react';
import { Button } from 'antd';
import { DownOutlined, LeftOutlined } from '@ant-design/icons';
import { BookOutlined, BulbOutlined, CodeOutlined } from '../theme/outlinedIcons';
import PageState from '../components/common/PageState';
import PcapReader, { PcapReaderOutline } from '../components/PcapReader';
import { getPcapLOInfo, PCAP_MODULES } from '../utils/learningObjectives';
import { useTheory, NAV } from '../utils/pcapTheoryStore';
import '../styles/pcapLearning.css';

const allCodes = NAV.flatMap(group => group.los);
const shortCode = code => code.replace('PCAP-31-03-', '');
const objectiveName = code => getPcapLOInfo(code)?.titleVi || code;

export default function LOTheoryPage({ initialCode, onSelectCode, onNavigateToModule, controls }) {
  const [selectedCode, setSelectedCode] = useState(initialCode);
  const [retry, setRetry] = useState(0);
  const requestedCode = onSelectCode ? initialCode : selectedCode;
  const activeCode = allCodes.includes(requestedCode) ? requestedCode : allCodes[0];
  const selectCode = onSelectCode || setSelectedCode;
  const { theory: documents, ready, error } = useTheory(activeCode, true, retry);
  const theory = documents[activeCode];
  const module = NAV.find(group => group.los.includes(activeCode));
  const sections = (Array.isArray(theory?.sections) ? theory.sections : []).map((section, index) => ({
    ...section, id: `pcap-lo-${shortCode(activeCode)}-phan-${index + 1}`, title: section.title?.trim() || `Phần ${index + 1}`,
  }));
  const quickRef = Array.isArray(theory?.quickRef) ? theory.quickRef : [];
  const hasContent = Boolean(theory?.summary?.trim() || sections.length || quickRef.length);
  const index = allCodes.indexOf(activeCode);
  const headingId = useId();

  const navigation = (
    <nav className="pcap-reader-nav" aria-label="Mục tiêu học tập PCAP">
      {onNavigateToModule && <Button icon={<LeftOutlined aria-hidden="true" />} onClick={onNavigateToModule}>Về học phần</Button>}
      <label>
        Học phần
        <select aria-label="Học phần" value={module.module} onChange={event => selectCode(NAV.find(group => group.module === Number(event.target.value)).los[0])}>
          {PCAP_MODULES.map(item => <option key={item.module} value={item.module}>{item.module}. {item.titleVi}</option>)}
        </select>
      </label>
      <div className="pcap-reader-index-list">
        {module.los.map(code => (
          <button key={code} type="button" aria-pressed={code === activeCode} onClick={() => selectCode(code)}>
            <span className="pcap-reader-number">{shortCode(code)}</span>
            <span>{objectiveName(code)}</span>
          </button>
        ))}
      </div>
      <label className="pcap-reader-menu">
        Mục tiêu học tập
        <select aria-label="Mục tiêu học tập" value={activeCode} onChange={event => selectCode(event.target.value)}>
          {module.los.map(code => <option key={code} value={code}>{shortCode(code)}. {objectiveName(code)}</option>)}
        </select>
      </label>
    </nav>
  );

  return (
    <PcapReader module={module.module} entry={activeCode} ready={ready && !error} headingId={headingId}
      title={theory?.fullName?.trim() || objectiveName(activeCode)}
      label={`Học phần ${module.module} · Mục tiêu ${shortCode(activeCode)}`}
      controls={controls} navigation={navigation}
      previous={{ label: 'Mục tiêu trước', action: index > 0 ? () => selectCode(allCodes[index - 1]) : undefined }}
      next={{ label: 'Mục tiêu tiếp theo', action: index < allCodes.length - 1 ? () => selectCode(allCodes[index + 1]) : undefined }}>
      {!ready ? <PageState title="Đang tải lý thuyết PCAP" busy />
        : error ? <PageState title="Chưa tải được lý thuyết PCAP" description="Kiểm tra kết nối rồi thử lại." error
          actions={<Button onClick={() => setRetry(value => value + 1)}>Thử lại</Button>} />
        : !hasContent ? <PageState icon={<BookOutlined />} title="Mục tiêu này chưa có tài liệu" description="Bạn có thể chọn mục tiêu khác trong mục lục." />
        : <React.Fragment key={activeCode}>
          {theory.summary && <div className="pcap-document-lead"><p className="pcap-theory-copy">{theory.summary}</p></div>}
          <PcapReaderOutline title="Mục lục bài đọc" sections={sections} />
          {sections.map(section => (
            <section className="pcap-reader-section" key={section.id} id={section.id}>
              <h3>{section.title}</h3>
              {section.content && <p className="pcap-theory-copy">{section.content}</p>}
              {section.subsections?.map((item, subIdx) => (
                <div className="pcap-theory-example" key={subIdx}>
                  {item.code?.trim() ? <details open={subIdx === 0}>
                    <summary><CodeOutlined aria-hidden="true" /> <strong>{item.title || 'Ví dụ mã Python'}</strong><DownOutlined className="pcap-chevron" aria-hidden="true" /></summary>
                    <pre><code>{item.code}</code></pre>
                  </details> : item.title && <h4>{item.title}</h4>}
                  {item.note && <p>{item.note}</p>}
                </div>
              ))}
            </section>
          ))}
          {quickRef.length > 0 && <section className="pcap-reader-section">
            <h3 className="pcap-heading-icon"><BulbOutlined aria-hidden="true" /> Kiến thức cần nhớ</h3>
            <div className="pcap-quick-reference">
              {quickRef.map((item, idx) => (
                <details key={idx}>
                  <summary><strong>{item.q}</strong><DownOutlined className="pcap-chevron" aria-hidden="true" /></summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </section>}
        </React.Fragment>}
    </PcapReader>
  );
}

export { NAV } from '../utils/pcapTheoryStore';
