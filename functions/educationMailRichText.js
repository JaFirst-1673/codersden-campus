const sanitizeHtml = require('sanitize-html');
const { compile } = require('html-to-text');

const color = /^(?:#[0-9a-f]{3,8}|[a-z]{1,24}|rgba?\([\d.,%\s]+\))$/i;
const policy = {
  allowedTags: [
    'p', 'div', 'br', 'span', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'sub', 'sup',
    'blockquote', 'pre', 'code', 'hr', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  ],
  allowedAttributes: {
    '*': ['style'],
    a: ['href'],
    ol: ['start'],
    li: ['value'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
  },
  allowedStyles: {
    '*': {
      color: [color],
      'background-color': [color],
      'font-size': [/^(?:[89]|[12]\d|3[0-6])(?:\.\d{1,2})?px$/],
      'font-weight': [/^(?:normal|bold|[1-9]00)$/],
      'font-style': [/^(?:normal|italic|oblique)$/],
      'text-align': [/^(?:start|end|left|center|right|justify)$/],
      'text-decoration': [/^(?:none|underline|line-through)(?: (?:underline|line-through))?$/],
      'text-decoration-line': [/^(?:none|underline|line-through)(?: (?:underline|line-through))?$/],
    },
  },
  allowedSchemes: ['https', 'http', 'mailto', 'tel'],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, { href }) => {
      let url;
      try {
        if (href && !href.startsWith('//')) url = new URL(href, 'https://codersden.tech').href;
      } catch {
        // Keep the text of a malformed link.
      }
      return { tagName, attribs: url ? { href: url } : {} };
    },
  },
};

const toText = compile({
  wordwrap: false,
  selectors: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map(selector => ({
    selector, options: { uppercase: false },
  })),
});

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function mailRichContent(sections) {
  return sections.flatMap(([heading, value]) => {
    if (typeof value !== 'string' || !value.trim()) return [];
    if (!/<\/?[a-z][\w-]*(?:\s|\/?>)/i.test(value)) {
      const text = value.trim().replace(/\r\n?/g, '\n');
      const html = text.split(/\n[ \t]*\n+/).map(paragraph =>
        `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`).join('');
      return [{ heading, html, text }];
    }
    const html = sanitizeHtml(value, policy);
    const text = toText(html).trim();
    return text ? [{ heading, html, text }] : [];
  });
}

function reportMailContent(report) {
  return mailRichContent([
    ['Nhận xét của giáo viên', report?.reviewContent],
    ['Kiến thức đã học', report?.kienThucDaHoc],
    ['Nội dung sắp học', report?.kienThucSapHoc],
  ]);
}

module.exports = { escapeHtml, mailRichContent, reportMailContent };
