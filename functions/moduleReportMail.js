const { escapeHtml: esc } = require('./educationMailRichText');

function renderModuleMail(details, name, origin) {
  const { title, subject, url, button, intro, className, subjectName, content = [] } = details;
  const reminder = details.kind === 'reportSignatureReminder';
  const note = reminder
    ? 'Đăng nhập bằng tài khoản học viên. Sau khi kiểm tra thông tin, chọn “Xác nhận đã đọc” ở cuối báo cáo.'
    : 'Liên kết mở trực tiếp báo cáo cá nhân. Vui lòng giữ riêng liên kết này.';
  const context = [subjectName, className].filter(Boolean).join(' · ');
  const sections = details.sections.slice(1).map(({ heading, rows }) => ({
    heading, rows: rows.filter(([, value]) => value != null && value !== ''),
  })).filter(section => section.rows.length);
  const headingStyle = 'margin:24px 0 10px;font-size:17px;line-height:24px;color:#102c54';
  const tables = sections.map(({ heading, rows }) => `
    <h2 style="${headingStyle}">${esc(heading)}</h2>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;border:1px solid #dce5f3;border-radius:12px;overflow:hidden">
      ${rows.map(([label, value], i) => {
        const score = label === 'Điểm tổng kết';
        return `<tr bgcolor="${score ? '#e4f7ef' : i % 2 ? '#f3f7fd' : '#ffffff'}">
          <td width="56%" style="padding:10px 12px;font-size:14px;line-height:21px;color:#344d70">${esc(label)}</td>
          <td align="right" style="padding:10px 12px;font-size:${score ? 18 : 14}px;line-height:21px;font-weight:bold;color:${score ? '#07634c' : '#142e55'}">${esc(value)}</td>
        </tr>`;
      }).join('')}
    </table>`).join('');
  // Rich content is sanitized by reportMailContent before rendering.
  const narrative = content.map(({ heading, html }) => `
    <h2 style="${headingStyle}">${esc(heading)}</h2>
    <div class="mail-report-prose" style="border-left:3px solid #4ebca7;padding:1px 0 1px 16px;color:#354c69;font-size:15px;line-height:24px">${html}</div>`).join('');
  const { frame, action, note: hint, subjectLine } = require('./campusMail');
  const html = frame({ title: reminder ? title.replace(/^Nhắc xác nhận báo cáo học phần/, 'Xác nhận báo cáo học phần') : title, name, context, intro, partner: true, mascot: true, warn: reminder,
    tag: reminder ? 'Chờ xác nhận' : 'Kết quả học tập',
    body: (url ? action(button, url) + hint(note) : '') + tables + narrative,
    footer: 'Chương trình liên kết TEKY Academy' });
  const text = [title, context, `Chào ${name},`, intro, url && `${button} · ${url}`, note,
    ...sections.map(({ heading, rows }) => [heading, ...rows.map(row => row.join(' · '))].join('\n')),
    ...content.map(({ heading, text }) => heading + '\n' + text)].filter(Boolean).join('\n\n');
  return { subject: subjectLine(subject), html, text };
}

module.exports = { renderModuleMail };
