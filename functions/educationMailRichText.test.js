const assert = require('node:assert/strict');
const { test } = require('node:test');
const { reportMailContent } = require('./educationMailRichText');

test('keeps the report author’s paragraphs, emphasis and lists without truncation', () => {
  const longParagraph = 'Kết quả học tập tiến bộ. '.repeat(48);
  const [review, learning] = reportMailContent({
    reviewContent: `<p>Kính gửi quý phụ huynh,<br><strong>Điểm nổi bật</strong></p>
      <ol><li>Chủ động</li><li><em>Hoàn thành bài</em></li></ol><p>${longParagraph}Cuối nhận xét.</p>`,
    kienThucDaHoc: 'Buổi 1\r\n- Cài đặt môi trường\r\n\r\nBuổi 2\r\nĐiểm < 10 & ghi chú',
  });
  assert.match(review.html, /<br\s*\/><strong>Điểm nổi bật<\/strong>/);
  assert.match(review.html, /<ol><li>Chủ động<\/li><li><em>Hoàn thành bài<\/em><\/li><\/ol>/);
  assert.match(review.html, /Cuối nhận xét\.<\/p>/);
  assert.match(review.text, /Kính gửi quý phụ huynh,\nĐiểm nổi bật/);
  assert.match(review.text, /1\. Chủ động\n +2\. Hoàn thành bài/);
  assert.match(learning.html, /<p>Buổi 1<br>- Cài đặt môi trường<\/p><p>Buổi 2<br>Điểm &lt; 10 &amp; ghi chú<\/p>/);
  assert.match(learning.text, /môi trường\n\nBuổi 2\nĐiểm < 10/);
});

test('keeps allowed formatting and links and removes unsafe markup from editor content', () => {
  const [review] = reportMailContent({ reviewContent: `
    <p onclick="bad()" style="font-weight:700;position:fixed;color:#185c48">Nhận xét</p>
    <script>bad()</script><img src="https://example.com/beacon">
    <a href="javascript:bad()">Bài 1</a><a href="/guide">Hướng dẫn</a>
  ` });
  assert.match(review.html, /style="font-weight:700;color:#185c48"/);
  assert.match(review.html, /<a>Bài 1<\/a>/);
  assert.match(review.html, /href="https:\/\/codersden\.tech\/guide"/);
  assert.doesNotMatch(review.html, /onclick|position|bad\(|<script|beacon/);
  assert.deepEqual(reportMailContent({ reviewContent: '<p><br></p>' }), []);
});
