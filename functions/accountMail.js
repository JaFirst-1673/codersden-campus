const campusUrl = 'https://codersden.tech';
const campusLogin = `${campusUrl}/login`;

const { esc: escapeHtml } = require('./campusMail');

function renderAccountMail({ subject, title, name, intro, credentials = [], classroom, actions, steps = [], note, footer }) {
  const actionText = actions.map(({ label, href }) => `${label}: ${href}`);
  const text = [
    `Chào ${name},`, '', intro, '',
    ...(classroom ? [classroom] : []), ...credentials.map(([label, value]) => `${label}: ${value}`), '',
    ...actionText, ...(note ? ['', note] : []),
    ...(steps.length ? ['', 'Việc cần làm khi đăng nhập lần đầu', ...steps.map((step, index) => `${index + 1}. ${step}`)] : []),
    '', footer,
  ].join('\n');

  const accountDetails = credentials.length > 0 ? `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f4f8ff"
        style="width:100%;table-layout:fixed;border:1px solid #d7e5f9;border-radius:12px;background:#f4f8ff;">
        ${credentials.map(([label, value], index) => `<tr>
          <td style="padding:12px 16px;${index ? 'border-top:1px solid #d7e5f9;' : ''}">
            <div style="color:#465d7d;font-size:12px;line-height:18px;font-weight:bold;">${escapeHtml(label)}</div>
            <div style="margin-top:3px;color:#112449;font-family:Consolas,Menlo,monospace;font-size:15px;line-height:22px;font-weight:bold;overflow-wrap:anywhere;word-break:break-all;">${escapeHtml(value)}</div>
          </td></tr>`).join('')}
      </table>` : '';
  const guide = steps.length ? `
      <h2 style="margin:23px 0 10px;color:#14254a;font-size:19px;line-height:25px;">Việc cần làm khi đăng nhập lần đầu</h2>
      <ol style="margin:0;padding-left:23px;color:#2f4565;font-size:14px;line-height:21px;">
        ${steps.map(step => `<li style="padding:0 0 6px 3px;">${escapeHtml(step)}</li>`).join('')}
      </ol>` : '';

  const mail = require('./campusMail');
  return { subject: mail.subjectLine(subject), text, html: mail.frame({
    tag: steps.length ? 'Tài khoản mới' : 'Bảo mật tài khoản',
    title, name, intro, mascot: !!steps.length, context: classroom, footer,
    body: accountDetails + actions.map((item, index) => index === 0 ? mail.action(item.label, item.href) :
        `<p style="margin:12px 0;font-size:14px">Đã đặt mật khẩu? <a style="color:#164ee6;font-weight:bold" href="${escapeHtml(item.href)}">${escapeHtml(item.label)} →</a></p>`).join('') +
      (note ? mail.note(note) : '') + guide,
  }) };
}
module.exports = { campusUrl, campusLogin, renderAccountMail };
