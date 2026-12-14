// Use table layouts and inline styles for email clients. Only pre-escaped text enters the layouts.
const themes = {
  excellent: ['#09122b', '#ffda83', 'Vinh danh', 'Vương miện vàng'],
  completion: ['#1047cc', '#1047cc', 'Hành trình học tập', 'Tên lửa cất cánh'],
  course: ['#fff8ef', '#422e66', 'Hành trình toàn khóa', 'Cờ trên đỉnh núi'],
  pcap_module: ['#062c32', '#5df4c5', 'PCAP / Python', 'Bảng mạch Python'],
  project: ['#eee8ff', '#4d2baa', 'Góc sáng tạo', 'Cửa sổ lập trình'],
  contest: ['#380e26', '#ab163e', 'Bảng vinh danh', 'Cúp chiến thắng'],
};
const table = (contents, style = '') =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed;${style}">${contents}</table>`;
const line = (content, style = '', klass = '') =>
  `<tr><td class="${klass}" style="overflow-wrap:anywhere;word-break:break-word;${style}">${content}</td></tr>`;
const font = 'Arial,Helvetica,sans-serif',
  serif = 'Trebuchet MS,Arial,sans-serif',
  mono = "'Courier New',monospace";
const block = (value, style, tag = 'div', klass = '') =>
  `<${tag} class="${klass}" style="margin:0;${style}">${value}</${tag}>`;
function layout({ custom, kind, title, name, label, date, code, copy, url, disclaimer, chapter, achievement }) {
  const [bg, accent, series, alt] = themes[kind];
  const art = (width = 620) =>
    `<img src="https://codersden.tech/brand/awards/${kind}-v2.png" width="${width}" alt="${alt}" style="display:block;width:100%;max-width:${width}px;height:auto;color:${['project', 'course'].includes(kind) ? '#312054' : 'white'};margin:0 auto;border:0">`;
  const header = require('./campusMail').masthead() +
    `<div style="margin-top:16px;padding:10px 14px;background:#0b2351;color:#6bf0d4;font:bold 12px/18px Consolas,monospace;letter-spacing:1.2px;text-transform:uppercase;border-radius:8px">&gt;_ &nbsp;${custom ? 'Ghi nhận thành tích' : series}</div>`;
  const over = (t, c = accent) =>
    block(t, `font:700 12px/1.5 ${font};letter-spacing:1.8px;text-transform:uppercase;color:${c}`);
  const hero = (t, c = '#14234b', f = font, size = 36) =>
    block(t, `font:700 ${size}px/1.18 ${f};letter-spacing:-.7px;padding:8px 0;color:${c}`, 'h1', 'hero');
  const sub = (t, c = '#23375b', size = 19, f = font) =>
    block(t, `font:700 ${size}px/1.4 ${f};color:${c};padding:5px 0`);
  const para = (t, c = '#475b78') => block(t, `font:16px/1.6 ${font};padding:12px 0 18px;color:${c}`, 'p');
  const button = (t, color = accent, ink = '#fff', radius = 10) =>
    `<a class="cta" href="${url}" style="display:inline-block;text-decoration:none;font:bold 16px/1.35 ${font};background:#164ee6;color:#fff;border:1px solid #164ee6;border-radius:10px;padding:15px 24px;mso-padding-alt:15px 24px">${custom ? 'Xem chứng chỉ' : t} &nbsp; →</a>`;
  const pad = (t, extra = '') => line(t, 'padding:26px 36px;' + extra, 'inset');
  const split = (text, illustration, w, reverse = false) => {
    const content = `<td class="stack" style="vertical-align:middle;overflow-wrap:anywhere"><div class="split" style="padding:24px 16px 24px 30px">${text}</div></td>`;
    const image = `<td class="stack" width="${w}" style="vertical-align:middle;text-align:center">${illustration}</td>`;
    return table('<tr>' + (reverse ? image + content : content + image) + '</tr>');
  };
  const id = block(code, `font:700 13px/1.6 ${mono};letter-spacing:.4px`);
  const details = (color = '#51627d') =>
    block('Cấp ngày ' + date + id, `padding:16px 0 0;font:13px/1.6 ${font};color:${color}`);
  const stat = achievement ? sub(achievement, '#743b24', 16) : '';
  let body;
  switch (kind) {
    case 'excellent':
      body =
        line(art()) +
        pad(
          over(title) +
            hero(name, '#fff6d8', serif, 42) +
            sub(label, '#f4d791', 19, serif) +
            block('✦ &nbsp; ✦ &nbsp; ✦', 'color:#e9bd67;padding:12px 0 0') +
            para(copy, '#dbe3f7') +
            button('Nhận chứng chỉ', accent, bg, 32) +
            details('#c0cce7'),
          'text-align:center;padding-top:8px;border-bottom:5px solid #dfad50;',
        );
      break;
    case 'completion':
      body =
        line(
          split(
            over(chapter ? 'Học phần ' + chapter : 'Chúc mừng em', '#bfeaff') + hero(title, '#fff', font, 35),
            art(238),
            238,
          ),
        ) +
        pad(
          sub('Chúc mừng ' + name + '!', accent, 23) +
            sub(label, '#0a2853', 17) +
            para(copy) +
            table(
              line(
                '● &nbsp; Đã hoàn thành &nbsp; ━━━━━ &nbsp; ✓',
                'color:#086a55;font:bold 14px Arial;padding:14px 16px;background:#e8faf3;border-radius:8px;',
              ),
            ) +
            block(button('Xem chứng chỉ'), 'padding-top:20px') +
            details(),
          'background:#fff;',
        );
      break;
    case 'course':
      body =
        pad(
          over('Gửi ' + name) + hero(title, accent, serif, 38) + sub(label, '#a14530', 19),
          'text-align:center;',
        ) +
        line(art()) +
        pad(
          sub('Một chặng đường đáng nhớ', accent, 23, serif) +
            para(copy) +
            button('Lưu chứng chỉ khóa học', accent, '#fff', 32) +
            details(),
          'text-align:center;',
        );
      break;
    case 'pcap_module':
      body =
        line(
          table(
            line(
              '● &nbsp; ● &nbsp; ● &nbsp;&nbsp; campus / pcap.py',
              `font:bold 14px ${mono};padding:14px 20px;background:#104048;color:#8ceada;`,
            ),
          ),
        ) +
        line(
          split(
            over(custom ? 'Chúc mừng em' : '✓ &nbsp; Module hoàn tất') +
              hero(title, '#f4ffff', mono, 30) +
              sub(label, '#ffdb79', 18, mono),
            art(205),
            214,
            true,
          ),
        ) +
        pad(
          block('&gt;&gt;&gt; ' + name, `font:bold 20px/1.4 ${mono};color:#66f8cd`) +
            para(copy, '#d2ebee') +
            button('Mở chứng chỉ PCAP', accent, bg, 5) +
            details('#b2d1d1'),
          'border-top:1px dashed #3e7977;text-align:left;',
        );
      break;
    case 'project':
      body =
        pad(
          over(title) +
            hero(label, '#251b45', font, 34) +
            sub((custom ? 'Chúc mừng ' : 'Tác giả · ') + name, accent, 18),
          'padding-bottom:4px;',
        ) +
        line(split(para(copy, '#392c58'), art(225), 230)) +
        pad(
          button('Xem chứng chỉ đồ án', '#2b1a50', '#fff', 5) + details(),
          'background:#fff;border-top:3px solid #291c4e;',
        );
      break;
    case 'contest':
      body =
        line(art()) +
        pad(over(title, '#ffd77c') + hero(name, 'white', font, 38), 'text-align:center;padding-top:12px;') +
        line(
          table(
            line(
              over(custom ? 'Thành tích' : 'Cuộc thi') + sub(label, '#37122a', 22) + stat,
              'background:#fff5db;padding:20px;text-align:center;border-radius:12px 12px 0 0;',
            ) +
              line(
                para(copy, '#55233a') + button('Xem chứng chỉ cuộc thi') + details('#714d60'),
                'text-align:center;border-top:2px dashed #e8bd7e;background:white;padding:8px 18px 20px;border-radius:0 0 12px 12px;',
              ),
            'border-collapse:separate;',
          ),
          'padding:0 20px 24px;',
        );
      break;
  }
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
 body{margin:0} @media only screen and (max-width:520px){.outer{padding:0!important}.box{border-radius:0!important}.inset{padding:20px!important}.hero{font-size:28px!important}.stack{display:block!important;width:100%!important}.stack img{width:158px!important}.split{text-align:center;padding:18px 18px 10px!important}.cta{display:block!important;padding:15px 8px!important;text-align:center}.top{padding:13px 16px!important}}
 </style></head><body style="margin:0;background:#edf2fa;font-family:${font}"><div style="display:none;max-height:0;overflow:hidden">Chúc mừng ${name}! ${label} · Chứng chỉ của em đã sẵn sàng.</div>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#edf2fa"><tr><td align="center" class="outer" style="padding:24px 12px">
 <!--[if mso]><table role="presentation" width="620"><tr><td><![endif]-->
 <table role="presentation" class="box" width="100%" cellspacing="0" cellpadding="0" bgcolor="${bg}" style="max-width:620px;table-layout:fixed;background:${bg};border-radius:20px;overflow:hidden;text-align:left">
 ${line(header, 'background:white;padding:14px 28px;', 'top')}${body}</table>
 <!--[if mso]></td></tr></table><![endif]-->
 <p style="max-width:470px;margin:16px;font:12px/1.65 ${font};color:#4a617e">Coder’s Den Campus &nbsp; · &nbsp; Learn. Build. Innovate.<br>${disclaimer}</p></td></tr></table></body></html>`;
}
module.exports = layout;
