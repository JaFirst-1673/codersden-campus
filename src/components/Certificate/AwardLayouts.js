import { QrCode, Ecc } from '@rc-component/qrcode/lib/libs/qrcodegen';
export function drawLayout({
  g,
  c,
  k,
  d,
  rect,
  text,
  fit,
  logo,
  mark,
  sign,
  other,
  scale,
  ink,
  gold,
  muted,
  accent,
  title,
  en,
  link,
  course,
  dates,
  disclaimer,
}) {
  const white = '#fff',
    blue = '#0e53bb',
    center = 'center',
    serif = 'Georgia, serif';
  const line = (path, color, width = 1) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke(new Path2D(path));
  };
  const fill = (path, color) => {
    g.fillStyle = color;
    g.fill(new Path2D(path));
  };
  function circle(x, y, r, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  function badge(x, y, r) {
    if (!d.seal) return;
    circle(x, y, r, gold);
    circle(x, y, r - 3, white);
    fit(mark, x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.44);
  }
  const centered = k === 'excellent' || k === 'course';
  let x = centered ? 594 : 80,
    w = centered ? 850 : 755,
    y = 206;
  const heading = c.customTitle || d.titles?.[k] || title;
  const subtitle = c.customTitle ? c.subtitle : en;
  const body =
    c.wording ||
    d.body ||
    {
      completion: 'đã hoàn thành tốt học phần ' + c.hocPhan + ' thuộc chương trình',
      excellent: 'đã đạt thành tích xuất sắc trong học phần ' + c.hocPhan,
      course: 'đã hoàn thành tốt khóa học',
      pcap_module: 'đã hoàn thành tốt nội dung ôn luyện nội bộ',
      project: 'được tuyên dương với đồ án',
      contest: 'được ghi nhận thành tích tại cuộc thi',
    }[k];
  rect(0, 0, 1188, 840, white);
  if (k === 'completion') {
    fill('M1188 0H650L980 325L771 614H1188Z', '#e9f5ff');
    fill('M1188 0H805L1070 265L835 605H1188Z', accent);
    fill('M1188 0H1000L1188 188Z', ink);
    for (let j = 0; j < 17; j++) line('M' + (769 + j * 11) + ' 0l265 265 -235 340', '#89d8ff', 0.8);
    for (let i = 0; i < 3; i++) {
      circle(1036 - i * 42, 334 + i * 61, 12, white);
      circle(1036 - i * 42, 334 + i * 61, 6, blue);
    }
    badge(1002, 170, 73);
    rect(80, 278, 80, 5, accent);
  } else if (k === 'excellent') {
    rect(0, 0, 1188, 840, '#fffaf0');
    for (let j = 0; j < 3; j++)
      line(
        'M' +
          (21 + j * 6) +
          ' ' +
          (21 + j * 6) +
          'H' +
          (1167 - j * 6) +
          'V' +
          (819 - j * 6) +
          'H' +
          (21 + j * 6) +
          'Z',
        gold,
        j === 1 ? 3 : 1,
      );
    for (const side of [1, -1]) {
      g.save();
      g.translate(594, 391);
      g.scale(side, 1);
      line('M335 170 Q525 45 427 -160', gold, 3);
      for (let i = 0; i < 13; i++) {
        const t = i / 13;
        const a = 335 + 380 * t - 288 * t * t,
          b = 170 - 250 * t - 80 * t * t;
        g.save();
        g.translate(a, b);
        g.rotate(0.85 - t * 1.3);
        fill('M0 0 Q-27 -9 -25 -44 Q-2 -32 0 0 M0 0 Q29 -8 30 -41 Q3 -33 0 0', gold);
        g.restore();
      }
      g.restore();
    }
    badge(594, 583, 34);
    w = 730;
    y = 220;
  } else if (k === 'course') {
    rect(0, 0, 1188, 840, ink);
    for (let i = 0; i < 50; i++) line('M0 ' + i * 7 + ' Q594 ' + (455 - i * 4) + ' 1188 ' + i * 7, '#4478a3', 0.6);
    fill('M43 67H1145V797H43Z', white);
    line('M55 79H1133V785H55Z', gold, 2);
    fill('M910 0H1030V241L970 199L910 241Z', accent);
    line('M918 0V226L970 189L1022 226V0', gold, 2);
    badge(970, 104, 45);
    line('M272 283H916', gold, 2);
    y = 232;
    w = 880;
  } else if (k === 'pcap_module') {
    rect(0, 0, 326, 615, '#042f36');
    for (let i = 0; i < 9; i++) {
      const a = 25 + i * 31,
        b = 80 + (i % 4) * 33;
      line('M' + a + ' 0V' + b + 'l32 32v56 M' + a + ' 615v-' + b + 'l-24 -24v-33', '#2b998d', 2);
      circle(a + 32, b + 88, 5, '#56e6bf');
      circle(a - 24, 558 - b, 4, '#56e6bf');
    }
    rect(0, 252, 326, 130, accent);
    text(c.customTitle ? '</>' : 'MODULE', 163, 302, 24, white, 245, 700, center, 'monospace');
    text(
      c.customTitle ? 'CODER’S DEN' : String(c.moduleNumber || 1).padStart(2, '0'),
      163,
      362,
      54,
      white,
      260,
      700,
      center,
      'monospace',
    );
    x = 381;
    w = 740;
    badge(1072, 92, 46);
  } else if (k === 'project') {
    rect(0, 0, 1188, 605, '#f6faff');
    for (let a = 0; a < 1188; a += 24) for (let b = 0; b < 605; b += 24) circle(a, b, 1, '#c6daef');
    rect(812, 0, 376, 605, ink);
    for (let i = 0; i < 3; i++) {
      g.save();
      g.translate(1000, 203 + i * 75);
      fill('M-139 0L0 -76L139 0L0 76Z', i === 0 ? accent : '#163d70');
      line('M-139 0L0 -76L139 0L0 76Z', '#afdcff', 2);
      g.restore();
    }
    text('</>', 1000, 367, 46, white, 200, 700, center, 'monospace');
    badge(1000, 489, 42);
    x = 68;
    w = 682;
  } else {
    rect(0, 0, 1188, 605, '#fff7f7');
    fill('M0 0H434L275 605H0Z', accent);
    fill('M0 0H170L0 605Z', ink);
    line('M451 0L292 605', gold, 5);
    g.save();
    g.translate(185, 270);
    line('M-62 -40H-103Q-102 39 -30 42M62 -40H103Q102 39 30 42', gold, 12);
    fill('M-75 -72H75Q70 31 10 63V110H52V125H-52V110H-10V63Q-70 31 -75 -72', gold);
    fill('M-65 -66H-8V50Q-58 21 -65 -66', '#ffe3a1');
    badge(0, -14, 32);
    for (let i = 0; i < 3; i++) {
      g.save();
      g.translate((i - 1) * 65, i === 1 ? -148 : -121);
      fill('M0 -23L6 -7L23 -7L10 4L14 21L0 11L-14 21L-10 4L-23 -7L-6 -7Z', '#ffdf88');
      g.restore();
    }
    g.restore();
    x = 465;
    w = 664;
  }
  fit(logo, centered ? 491 : x - 11, k === 'course' ? 94 : 50, 206, 68);
  const align = centered ? center : 'left';
  const row = (s, dy, size, color, bold = 400, font) => text(s, x, y + dy, size, color, k === 'course' && dy === 0 ? 610 : w, bold, align, font);
  row(heading, 0, 48, ink, 700, centered ? serif : undefined);
  if (d.language !== 'vi') row(subtitle, 35, 17, accent, 700);
  row(d.issuer + ' chứng nhận học viên', 112, 19, muted);
  row(c.studentName, 187, 63, accent, 700, d.serif === false ? 'Arial' : serif);
  row(body, 240, 19, muted);
  row(course, 284, 30, ink, 700);
  row(c.skills, 322, 17, muted);
  rect(76, 621, 1036, 1, '#b5c9e2');
  text('Ngày hoàn thành', 82, 662, 14, muted);
  text(dates[0], 82, 691, 18, ink, 190, 700);
  text('Ngày cấp', 82, 723, 14, muted);
  text(dates[1], 82, 748, 18, ink, 190, 700);
  function signature(img, pos, role, name) {
    fit(img, pos - 90, 625, 180, 72);
    text(role, pos, 719, 14, muted, 200, 400, center);
    text(name, pos, 747, 18, ink, 215, 700, center);
  }
  signature(sign, d.second ? 384 : 508, 'Giáo viên phụ trách', d.signer);
  if (d.second) signature(other, 617, 'Đại diện đơn vị', d.second);
  const end = d.qr === false ? 1102 : 959;
  text(c.demo ? 'BẢN MẪU · CHƯA PHÁT HÀNH' : 'MÃ CHỨNG CHỈ', end, 663, 13, muted, 218, 700, 'right');
  text(c.certCode, end, 692, 15, ink, 222, 700, 'right');
  text('codersden.tech', end, 723, 15, accent, 215, 700, 'right');
  if (d.qr !== false) {
    const qr = QrCode.encodeText(c.demo ? 'https://codersden.tech/' : link, Ecc.MEDIUM);
    const step = Math.floor((144 * scale) / (qr.size + 8)) / scale;
    const start = Math.round((1040 - (qr.size * step) / 2) * scale) / scale,
      top = Math.round((692 - (qr.size * step) / 2) * scale) / scale;
    rect(968, 625, 144, 144, white);
    for (let i = 0; i < qr.size; i++)
      for (let j = 0; j < qr.size; j++)
        if (qr.getModule(i, j)) rect(start + i * step, top + j * step, step, step, ink);
  }
  text(disclaimer, 594, 778, 13, muted, 990, 400, center);
}
