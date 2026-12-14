const esc = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
const campus = 'https://codersden.tech';
const subjectLine = value => "[Coder's Den] " + String(value).replace(/[\r\n]+/g, ' ').trim();
function masthead(partner = false) {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
    <td><img src="${campus}/brand/logo-horizontal.png" width="120" alt="Coder’s Den" style="display:block;width:120px;max-width:100%;height:auto"></td>
    <td align="right">${partner ? `<img src="${campus}/brand/teky-academy.png" width="82" alt="TEKY Academy" style="vertical-align:middle">` : '<span style="color:#164cdb;font:bold 13px/1.5 Consolas,monospace;letter-spacing:1px">&lt;campus /&gt;</span>'}</td></tr></table>`;
}
const action = (label, url) => `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:20px 0 10px;max-width:100%"><tr><td bgcolor="#164ee6" style="border-radius:10px;mso-padding-alt:14px 20px"><a href="${esc(url)}" style="display:inline-block;color:#fff;text-decoration:none;padding:14px 20px;font:bold 15px/21px Arial,sans-serif">${esc(label)} &nbsp;→</a></td></tr></table>`;
const note = value => `<p style="margin:10px 0 0;font:13px/20px Arial,sans-serif;color:#506382">${esc(value)}</p>`;
// body is trusted template markup. Escape user fields at the point of interpolation.
function frame({ title, tag, context, name, intro, body, partner, icon, warn, footer, mascot = false }) {
  const tint = warn ? '#ffc978' : '#6bf0d4';
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title><style>
  .mail-report-prose p,.mail-report-prose ul,.mail-report-prose ol{margin:0 0 12px}
  .mail-report-prose li{margin-bottom:5px}.mail-report-prose img{max-width:100%;height:auto}
  .mail-report-prose pre{white-space:pre-wrap}.mail-report-prose table{width:100%;table-layout:fixed}
  @media(max-width:520px){.mascot{width:70px!important}.pad{padding:20px 16px!important}.outer{padding:8px 4px!important}.headline{font-size:24px!important;line-height:30px!important}}
  </style></head><body style="margin:0;background:#edf3fc">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(intro || title)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#edf3fc"><tr><td class="outer" align="center" style="padding:28px 12px">
  <!--[if mso]><table role="presentation" width="620"><tr><td><![endif]-->
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:620px;table-layout:fixed;border-radius:20px;overflow:hidden;text-align:left;overflow-wrap:anywhere;word-wrap:break-word;font:16px/25px Arial,Helvetica,sans-serif;color:#203755">
  <tr><td class="pad" style="padding:18px 32px">${masthead(partner)}</td></tr>
  <tr><td bgcolor="#0b2351" class="pad" style="padding:27px 32px 30px;background-color:#0b2351;background-image:linear-gradient(110deg,#081937,#133996);border-bottom:4px solid ${tint}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr><td style="vertical-align:middle">
  <div style="color:${tint};font:bold 12px/20px Consolas,monospace;letter-spacing:1px;text-transform:uppercase">${icon ? `<img src="${esc(icon)}" alt="" width="24" height="24" style="vertical-align:middle;background:white;border-radius:7px;padding:4px;margin-right:10px">` : '&gt;_ '}${esc(tag)}</div>
  <h1 class="headline" style="color:#fff;margin:12px 0 0;font:bold 30px/37px Arial,sans-serif;letter-spacing:-.6px">${esc(title)}</h1>
  ${context ? `<p style="color:#d4e4ff;margin:8px 0 0;font:14px/21px Arial,sans-serif">${esc(context)}</p>` : ''}</td>
  ${mascot ? `<td class="mascot" width="135" valign="bottom"><img src="${campus}/brand/artwork/mascot-420.png" alt="" width="135" style="width:100%;height:auto;display:block"></td>` : ''}
  </tr></table></td></tr>
  <tr><td class="pad" style="padding:26px 32px 30px">${name ? `<p style="margin:0 0 9px;color:#0a2146;font-weight:bold">Chào ${esc(name)},</p>` : ''}
  ${intro ? `<p style="margin:0 0 16px">${esc(intro)}</p>` : ''}${body}</td></tr>
  <tr><td class="pad" style="border-top:1px solid #dee8f6;padding:18px 32px;color:#526888;font:12px/19px Arial,sans-serif"><strong style="color:#133467">Coder’s Den Campus</strong> &nbsp; · &nbsp; Learn. Build. Innovate.${footer ? '<br>'+esc(footer) : ''}</td></tr></table>
  <!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
}
function parentMail(subject, text) {
  return { subject: subjectLine(subject), text, html: frame({ tag:'Trao đổi với gia đình', title:subject, mascot:true,
    body:esc(text).replace(/\r?\n/g,'<br>'), footer:'Thư từ giáo viên và điều phối viên phụ trách lớp.' }) };
}
module.exports = { esc, frame, action, note, masthead, subjectLine, parentMail };
