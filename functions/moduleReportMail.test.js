const assert = require('node:assert/strict');
const test = require('node:test');
const { renderModuleMail } = require('./moduleReportMail');
const { resourceRows, recipientSections } = require('./educationMailDetails');
for (const kind of ['report', 'reportSignatureReminder']) {
  test(kind + ' uses module details and preserves recipient links', () => {
    const resource = { hocPhan: 8, buoi: 12, startTime: '14:30' };
    const rows = resourceRows(kind, resource, {}, 'Web');
    assert.doesNotMatch(JSON.stringify(rows), /buổi|14:30/i);
    const title = 'Báo cáo học phần 8';
    const sections = [{ rows }, ...recipientSections(kind, { report: { isPublished:true, gpa10:8.200000000000001 },
      reportGrades:[{title:'Thi',score:6.550000000000001},{title:'Bài tập', score:0}] }, resource)];
    const url = 'https://example.com/test?a=1&b=2';
    const { html, text } = renderModuleMail({title, subject:title, kind, url, sections, button:'Xem', intro:'Xem điểm'}, '<em>', 'https://example.com');
    assert.match(html, /&lt;em&gt;/);
    assert.match(html, /a=1&amp;b=2/);
    assert.ok(text.includes(url));
    assert.doesNotMatch(html + text, /Buổi 12|00000001/);
    if (kind === 'report') assert.match(text, /8,2[\s\S]*6,55[\s\S]*0 điểm/);
    else { assert.match(text, /Xác nhận đã đọc/); assert.doesNotMatch(html + text, /ký xác nhận/i); }
  });
}
