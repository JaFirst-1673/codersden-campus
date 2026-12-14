import React, { useEffect, useRef } from 'react';
import { Button } from 'antd';
import { DownOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons';
import { UnorderedListOutlined } from '../theme/outlinedIcons';
import PcapModuleIcon from './PcapModuleIcon';

export function PcapReaderOutline({ sections, title }) {
  if (sections.length < 2) return null;
  return (
    <details className="pcap-document-outline">
      <summary><UnorderedListOutlined aria-hidden="true" /> <strong>{title}</strong><DownOutlined className="pcap-chevron" aria-hidden="true" /></summary>
      <ol>
        {sections.map(({ id, title }) => <li key={id}><a href={`#${encodeURIComponent(id)}`}>{title}</a></li>)}
      </ol>
    </details>
  );
}

export default function PcapReader({ module, headingId, title, label, navigation, controls, entry, ready, previous, next, children }) {
  const articleRef = useRef(null);
  const headingRef = useRef(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: 'start' });
  }, [entry]);

  useEffect(() => {
    if (!ready || !window.location.hash) return;
    let id;
    try {
      id = decodeURIComponent(window.location.hash.slice(1));
    } catch {
      return;
    }
    const target = document.getElementById(id);
    if (articleRef.current?.contains(target)) target.scrollIntoView({ block: 'start' });
  }, [ready, entry]);

  const changePage = action => {
    moveFocus.current = true;
    action();
  };

  return (
    <div className="pcap-reader" data-pcap-module={module}>
      <aside className="pcap-reader-index">
        {controls && <div className="pcap-reader-controls">{controls}</div>}
        {navigation}
      </aside>
      <article className="pcap-reader-text" aria-labelledby={headingId} ref={articleRef}>
        <header className="pcap-reader-heading pcap-module-heading">
          <PcapModuleIcon module={module} />
          <div>
            <span className="pcap-reader-kicker">{label}</span>
            <h2 id={headingId} tabIndex={-1} ref={headingRef}>{title}</h2>
          </div>
        </header>
        <div className="pcap-reader-body">
          {children}
          <nav className="pcap-reader-footer" aria-label="Trang tài liệu trước và tiếp theo">
            <Button icon={<LeftOutlined aria-hidden="true" />} disabled={!previous.action} onClick={() => changePage(previous.action)}>{previous.label}</Button>
            <Button icon={<RightOutlined aria-hidden="true" />} disabled={!next.action} onClick={() => changePage(next.action)}>{next.label}</Button>
          </nav>
        </div>
      </article>
    </div>
  );
}
