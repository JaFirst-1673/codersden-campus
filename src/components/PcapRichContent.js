import React, { useMemo } from 'react';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';

export default function PcapRichContent({ value }) {
  const html = useMemo(() => {
    const template = document.createElement('template');
    template.innerHTML = sanitizeRichHtml(value);
    template.content.querySelectorAll('table').forEach(table => {
      const wrapper = document.createElement('div');
      wrapper.className = 'pcap-doc-table';
      wrapper.tabIndex = 0;
      wrapper.setAttribute('role', 'region');
      wrapper.setAttribute('aria-label', table.caption?.textContent.trim() || 'Bảng trong tài liệu');
      table.replaceWith(wrapper);
      wrapper.append(table);
    });
    return template.innerHTML;
  }, [value]);

  return <div className="pcap-doc-content" dangerouslySetInnerHTML={{ __html: html }} />;
}
