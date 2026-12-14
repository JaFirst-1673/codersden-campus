const fs = require('node:fs');
const path = require('node:path');

const build = path.resolve(process.env.BUILD_PATH || 'build');
const origin = 'https://codersden.tech';
const name = 'Coder’s Den Campus';
const artwork = '/brand/artwork/campus-mascot-lab.jpg';
const compactArtwork = '/brand/artwork/campus-mascot-lab-840.jpg';
const projectArtwork = '/brand/artwork/campus-mascot-projects.jpg';

const links = [
  ['/#chuong-trinh', 'Chương trình học'],
  ['/#du-an', 'Dự án'],
  ['/luyen-thi-chuyen-tin', 'Luyện thi'],
  ['/campus', 'Campus'],
];

const topics = [
  ['Ngôn ngữ lập trình', 'Bắt đầu với biến, điều kiện và vòng lặp. Tiến tới viết chương trình hoàn chỉnh bằng Python, C++ hoặc JavaScript.', ['Python', 'C++', 'JavaScript']],
  ['Thuật toán và hướng đối tượng', 'Phân tích bài toán, chọn cấu trúc dữ liệu, đánh giá độ phức tạp và tổ chức chương trình bằng lớp và đối tượng.', ['Cấu trúc dữ liệu', 'OOP']],
  ['Ứng dụng máy tính', 'Dùng Tkinter để tạo giao diện, xử lý sự kiện, nhập dữ liệu và lưu kết quả trong một ứng dụng Python.', ['Python', 'Tkinter']],
  ['Phát triển web', 'Xây dựng website từ giao diện đến máy chủ. Thực hành biểu mẫu, API và cơ sở dữ liệu qua một dự án web.', ['Flask', 'Django', 'ReactJS']],
  ['Dữ liệu và hình ảnh', 'Đọc, làm sạch và trực quan hóa dữ liệu. Xử lý ảnh bằng Python để làm quen với các bước đầu của AI và Machine Learning.', ['Python', 'Xử lý ảnh', 'Machine Learning']],
  ['Luyện thi Tin học', 'Rèn cách đọc ràng buộc, tự tạo test và luyện giải có giới hạn thời gian cho Chuyên Tin, Học sinh giỏi Tin, Tin học trẻ và HKICO.', ['Chuyên Tin', 'HSG Tin', 'HKICO']],
];

const curriculum = `
  <section class="section curriculum" id="chuong-trinh" aria-labelledby="program-title">
    <div class="section-head">
      <h2 id="program-title">Chương trình học</h2>
      <p>Học từ cơ bản đến nâng cao, qua bài tập ngắn, bài toán thuật toán và dự án hoàn chỉnh.</p>
    </div>
    <div class="topic-grid">
      ${topics.map(([title, description, tags]) => `
        <article class="topic">
          <h3>${title}</h3>
          <p>${description}</p>
          <ul class="tags" aria-label="Chủ đề">${tags.map(tag => `<li>${tag}</li>`).join('')}</ul>
        </article>`).join('')}
    </div>
  </section>
  <section class="project-band" id="du-an" aria-labelledby="project-title">
    <div class="section project-inner">
      <figure><img src="${projectArtwork}" width="1672" height="941" loading="lazy" decoding="async" alt="Linh vật Coder’s Den minh họa các dự án web, dữ liệu và ứng dụng Python"></figure>
      <div>
        <h2 id="project-title">Lập trình qua dự án</h2>
        <p>Chia sản phẩm thành các tính năng nhỏ, viết code, kiểm thử và trình bày cách mình giải quyết vấn đề.</p>
        <dl class="examples">
          <div><dt>Ứng dụng quản lý chi tiêu</dt><dd>Nhập giao dịch và xem tổng theo nhóm bằng Tkinter.</dd></div>
          <div><dt>Website câu lạc bộ</dt><dd>Hiển thị sự kiện và tạo biểu mẫu đăng ký với Django hoặc Flask và ReactJS.</dd></div>
          <div><dt>Bộ lọc ảnh bằng Python</dt><dd>Thử biến đổi màu, tách vùng ảnh và so sánh kết quả.</dd></div>
        </dl>
      </div>
    </div>
  </section>
  <section class="section exams">
    <div class="section-head">
      <h2>Luyện thi theo mục tiêu</h2>
      <p>Tập trung vào kỹ năng giải bài, kiểm thử và trình bày lời giải cho từng kỳ thi.</p>
    </div>
    <div class="exam-grid">
      <article><h3>Chuyên Tin vào lớp 10</h3><p>Luyện theo đề Sở GD&amp;ĐT TP.HCM và Phổ thông Năng khiếu.</p></article>
      <article><h3>Học sinh giỏi Tin</h3><p>Luyện thuật toán theo chủ đề, tối ưu lời giải và kiểm thử các trường hợp biên.</p></article>
      <article><h3>Tin học trẻ &amp; HKICO</h3><p>Luyện đọc đề, quản lý thời gian và rà soát chương trình trước khi nộp.</p></article>
    </div>
    <a class="button outline" href="/luyen-thi-chuyen-tin">Xem phương pháp luyện thi <span aria-hidden="true">↗</span></a>
  </section>
  <section class="action-band"><div class="section">
    <div><h2>Đã có tài khoản Campus?</h2><p>Xem lịch, bài tập được giao, kết quả và nhận xét của giáo viên.</p></div>
    <a class="button light" href="/login">Đăng nhập Campus <span aria-hidden="true">↗</span></a>
  </div></section>`;

const pages = [
  {
    path: '/',
    title: 'Coder’s Den Campus | Học lập trình, làm dự án và luyện thi Tin',
    description: 'Học Python, C++, JavaScript, thuật toán, phát triển web và xử lý dữ liệu qua dự án. Luyện thi Chuyên Tin, Học sinh giỏi Tin, Tin học trẻ và HKICO.',
    heading: 'Học lập trình.<br>Làm dự án.<br><em>Luyện thi Tin.</em>',
    lead: 'Từ những dòng code đầu tiên đến sản phẩm tự xây dựng và đề thi chuyên Tin.',
    body: curriculum,
    variant: 'home',
  },
  {
    path: '/campus',
    title: 'Hướng dẫn học trên Coder’s Den Campus',
    description: 'Cách vào lớp, xem lịch học, nộp bài lập trình, chạy test mẫu và theo dõi kết quả trên Coder’s Den Campus.',
    heading: 'Lớp học của bạn',
    lead: 'Xem lịch, mở bài tập được giao và đọc nhận xét của giáo viên trong Coder’s Den Campus.',
    variant: 'guide',
    actions: '<a class="button" href="/login">Vào lớp học <span aria-hidden="true">↗</span></a><a class="button outline" href="#huong-dan">Cách sử dụng</a>',
    visual: `<div class="workspace-visual" aria-label="Minh họa không gian học tập">
      <img src="/brand/artwork/mascot-420.png" width="420" height="420" alt="Linh vật Campus dùng máy tính">
      <div class="workspace-preview"><span>Trong lớp học</span><strong>Bài tập lập trình</strong>
        <ul><li>Đọc đề và ví dụ</li><li>Chạy test tùy chỉnh</li><li>Nộp bài và xem phản hồi</li></ul>
      </div>
    </div>`,
    body: `
      <section class="section workflow" id="huong-dan">
        <div class="section-head"><h2>Từ mở bài đến nhận phản hồi</h2></div>
        <ol class="workflow-grid">
          <li><h3>Mở bài được giao</h3><p>Đăng nhập bằng email đã đăng ký. Vào mục Bài tập để xem đề, dữ liệu mẫu và thời hạn nộp.</p></li>
          <li><h3>Viết code và tự kiểm tra</h3><p>Chọn ngôn ngữ, chạy test mẫu rồi tự nhập dữ liệu ở mục Chạy tùy chỉnh trước khi nộp.</p></li>
          <li><h3>Xem kết quả</h3><p>Mở lại bài đã nộp để xem kết quả và nhận xét khi giáo viên công bố.</p></li>
        </ol>
      </section>
      <section class="help-band"><div class="section help-inner">
        <h2>Hỗ trợ tài khoản</h2>
        <div>
          <details><summary>Quên mật khẩu thì làm gì?</summary><p>Chọn Quên mật khẩu ở trang đăng nhập và kiểm tra hộp thư cá nhân đã đăng ký.</p></details>
          <details><summary>Vì sao chưa thấy lớp hoặc bài tập?</summary><p>Kiểm tra email đăng nhập rồi nhờ giáo viên phụ trách xác nhận lớp và thời gian mở bài.</p></details>
          <details><summary>Bài chạy đúng mẫu nhưng chưa đạt thì sao?</summary><p>Thử dữ liệu nhỏ nhất, lớn nhất và giá trị lặp. Kiểm tra lại ràng buộc và định dạng đầu ra trước khi nộp lại.</p></details>
        </div>
      </div></section>`,
  },
  {
    path: '/luyen-thi-chuyen-tin',
    title: 'Luyện thi Chuyên Tin, Học sinh giỏi Tin và HKICO | Coder’s Den Campus',
    description: 'Luyện thi vào lớp 10 Chuyên Tin TP.HCM và PTNK, Học sinh giỏi Tin, Tin học trẻ và HKICO. Rèn đọc đề, chọn thuật toán và tự kiểm thử.',
    heading: 'Luyện thi Tin học',
    lead: 'Luyện đề theo mục tiêu, rèn thuật toán và thử các trường hợp biên trước khi nộp bài.',
    variant: 'contest',
    actions: '<a class="button" href="#bai-mau">Thử bài mẫu <span aria-hidden="true">↓</span></a><a class="button outline" href="/login">Vào lớp luyện thi</a>',
    visual: `<figure class="contest-visual"><img src="${projectArtwork}" width="1672" height="941" alt="Linh vật Coder’s Den trong phòng thực hành Tin học" fetchpriority="high"></figure>`,
    body: `
      <section class="section contest-tracks">
        <div class="section-head"><h2>Bạn đang ôn kỳ thi nào?</h2></div>
        <div class="exam-grid">
          <article><h3>Chuyên Tin vào lớp 10</h3><p>Luyện đề của Sở GD&amp;ĐT TP.HCM và Phổ thông Năng khiếu. Tập đọc định dạng vào ra và chọn lời giải theo từng nhóm ràng buộc.</p></article>
          <article><h3>Học sinh giỏi Tin</h3><p>Ôn theo dạng bài và cấu trúc dữ liệu. Rèn cách đánh giá độ phức tạp và kiểm tra lời giải bằng dữ liệu lớn.</p></article>
          <article><h3>Tin học trẻ</h3><p>Tập giải bài có bấm giờ, kiểm tra định dạng kết quả và rà soát chương trình trước khi nộp.</p></article>
          <article><h3>HKICO</h3><p>Luyện đọc đề, chọn cách giải và phân bổ thời gian khi làm nhiều bài trong cùng một lượt.</p></article>
        </div>
      </section>
      <section class="practice-band" id="bai-mau"><div class="section practice-inner">
        <div class="practice-copy">
          <h2>Thực hành với một bài ngắn</h2>
          <p>Cho một dãy có ít nhất hai số nguyên. Tìm tổng của hai phần tử lớn nhất ở hai vị trí khác nhau.</p>
          <p>Với dãy <code>4 1 8 8</code>, kết quả là <code>16</code> vì hai số 8 ở hai vị trí khác nhau.</p>
          <details><summary>Gợi ý cách giải</summary><p>Duyệt dãy một lần và lưu hai giá trị lớn nhất đã gặp. Thử cả dãy có toàn số âm để kiểm tra cách khởi tạo.</p></details>
        </div>
        <form class="practice-console" id="sample-form">
          <label for="sample-input">Dãy số nguyên</label>
          <input id="sample-input" name="numbers" value="4 1 8 8" maxlength="300" required>
          <button class="button" type="submit">Tính kết quả</button>
          <output id="sample-result" for="sample-input" aria-live="polite">Kết quả mẫu · 16</output>
          <noscript><p>Bật JavaScript để thử với dãy số của bạn.</p></noscript>
        </form>
      </div></section>
      <section class="section contest-next">
        <div><h2>Luyện đề trong Campus</h2><p>Đăng nhập rồi mở Bài tập để xem đề giáo viên đã giao.</p></div>
        <a class="button" href="/login">Mở Campus <span aria-hidden="true">↗</span></a>
      </section>`,
  },
];

const escape = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));

const organization = {
  '@type': 'Organization', '@id': origin + '/#organization',
  name: 'Coder’s Den', url: origin + '/', logo: origin + '/brand/logo-symbol-144.png',
};
const website = {
  '@type': 'WebSite', '@id': origin + '/#website',
  name, alternateName: ["Coder's Den Campus", 'Coder’s Den', 'codersden.tech'],
  url: origin + '/', inLanguage: 'vi', publisher: { '@id': organization['@id'] },
};

function structuredData(page) {
  const nodes = page.path === '/' ? [organization, website] : [{
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name, item: origin + '/' },
      { '@type': 'ListItem', position: 2, name: page.heading, item: origin + page.path },
    ],
  }];
  if (page.path === '/campus') {
    nodes.push({
      '@type': 'WebApplication', name,
      url: origin + page.path, operatingSystem: 'Web',
      applicationCategory: 'EducationalApplication', description: page.description,
      publisher: { '@id': organization['@id'] },
    });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replace(/</g, '\\u003c');
}

function render(page) {
  const home = page.path === '/';
  const indexable = page.path !== null;
  const stylesheet = '/public-site.css?v=3';
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="script-src 'self'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(page.title)}</title>
  <meta name="description" content="${escape(page.description)}">
  ${page.path === '/' ? '<meta name="google-site-verification" content="3H6m1lL3yGc1GdPHTL2Utj9DSUNZBOKfpnCyfjF2w0M">' : ''}
  <meta name="theme-color" content="#f5f8ff">
  ${indexable ? `<link rel="canonical" href="${origin + page.path}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="vi_VN">
  <meta property="og:site_name" content="${name}">
  <meta property="og:title" content="${escape(page.title)}">
  <meta property="og:description" content="${escape(page.description)}">
  <meta property="og:url" content="${origin + page.path}">
  <meta property="og:image" content="${origin + artwork}">
  <meta property="og:image:width" content="1672">
  <meta property="og:image:height" content="941">
  <meta property="og:image:alt" content="Linh vật Coder’s Den trong phòng lập trình minh họa">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${structuredData(page)}</script>`
    : '<meta name="robots" content="noindex">'}
  <link rel="icon" href="/brand/logo-symbol-144.png" type="image/png" sizes="144x144">
  <link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
  <link rel="stylesheet" href="${stylesheet}">
  ${page.variant === 'contest' ? '<script src="/campus-practice.js" defer></script>' : ''}
</head>
<body class="theme-${page.variant || 'default'}">
  <a class="skip" href="#main">Đến nội dung chính</a>
  <header class="site-header">
    <div class="section nav">
      <a class="brand" href="/" aria-label="Trang chủ Coder’s Den Campus">
        <img src="/brand/logo-symbol.svg" width="42" height="42" alt=""><span>Coder’s Den <b>Campus</b></span>
      </a>
      <nav aria-label="Điều hướng chính">${links.map(([href, label]) =>
        `<a href="${href}"${href === page.path ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
      <a class="button small" href="/login">Đăng nhập <span aria-hidden="true">↗</span></a>
    </div>
  </header>
  <main id="main">
    <section class="hero ${home ? 'home-hero' : 'page-hero'}">
      <div class="section hero-inner">
        <div class="hero-copy">
          ${home ? '<p class="hero-name">Coder’s Den Campus</p>' : ''}
          <h1>${home ? page.heading : escape(page.heading)}</h1>
          <p class="hero-lead">${escape(page.lead)}</p>
          ${home ? `<div class="hero-actions"><a class="button" href="#chuong-trinh">Xem chương trình <span aria-hidden="true">↓</span></a>
            <a class="button outline" href="/luyen-thi-chuyen-tin">Khám phá luyện thi</a></div>`
            : page.actions ? `<div class="hero-actions">${page.actions}</div>` : ''}
        </div>
        ${home ? `<figure class="hero-art"><img src="${artwork}" srcset="${compactArtwork} 840w, ${artwork} 1672w"
          sizes="(max-width: 688px) calc(100vw - 2rem), 48vw" width="1672" height="941"
          alt="Linh vật Coder’s Den đeo tai nghe và lập trình trên máy tính" fetchpriority="high"></figure>` : page.visual || ''}
      </div>
    </section>
    ${page.body}
  </main>
  <footer class="site-footer"><div class="section">
    <a class="footer-brand" href="/">Coder’s Den Campus</a>
    <a href="/privacy">Chính sách quyền riêng tư</a>
  </div></footer>
</body>
</html>
`;
}

const shell = fs.readFileSync(path.join(build, 'index.html'), 'utf8');
if (!shell.includes('id="root"') || !shell.includes('content="noindex"')) {
  throw new Error('Expected the Campus app shell with a noindex directive.');
}
const boot = fs.readFileSync(path.join(__dirname, 'start-campus.js'), 'utf8').replace(/\r\n/g, '\n');
const hash = require('node:crypto').createHash('sha256').update(boot).digest('base64');
const app = shell
  .replace(/<script defer="defer" src="([^"]+)"><\/script>/, '<meta id="campus-js" content="$1">')
  .replace(/<link href="([^"]+)" rel="stylesheet"\s*\/?>/, '<meta id="campus-css" content="$1">')
  .replace("script-src 'self'", `script-src 'self' 'sha256-${hash}'`)
  .replace('</body>', () => `<script>${boot}</script></body>`);
if (!['campus-js', 'campus-css', 'campus-start'].every(id => app.includes(`id="${id}"`)) ||
    !app.includes(hash) || app.includes('rel="stylesheet"') || app.includes('<script defer')) {
  throw new Error('Unexpected Campus startup assets or CSP. Check the production template.');
}
fs.writeFileSync(path.join(build, 'app.html'), app);
for (const file of ['be-vietnam-pro-regular.woff2', 'be-vietnam-pro-bold.woff2']) {
  fs.copyFileSync(path.join(__dirname, '../src/assets/brand-fonts', file), path.join(build, 'fonts', file));
}
for (const page of pages) {
  const filename = page.path === '/' ? 'index.html' : page.path.substring(1) + '.html';
  fs.writeFileSync(path.join(build, filename), render(page));
}
fs.writeFileSync(path.join(build, '404.html'), render({
  path: null,
  title: 'Không tìm thấy trang | Coder’s Den Campus',
  description: 'Đường dẫn này không còn khả dụng.',
  heading: 'Không tìm thấy trang',
  lead: 'Kiểm tra lại địa chỉ hoặc về trang chủ để tiếp tục.',
  body: '<div class="section article"><a class="button" href="/">Về trang chủ</a></div>',
}));
const urlEntries = pages.map(page => `  <url><loc>${origin + page.path}</loc></url>`).join('\n');
fs.writeFileSync(path.join(build, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>\n`);
console.log('Built the public Campus site, sitemap and 404 page.');
