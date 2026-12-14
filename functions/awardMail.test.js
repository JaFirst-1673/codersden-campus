const test = require('node:test');
const assert = require('node:assert/strict');
const { sampleMail, renderAwardMail } = require('./awardMail');
test('every template has a private Campus link and responsive text', () => {
  for (const k of ['completion', 'excellent', 'course', 'project', 'contest', 'pcap_module', 'custom']) {
    const { text, html } = sampleMail(k);
    assert.match(html, /max-width:520px/);
    assert.match(text, /không có giá trị pháp lý/);
    assert.match(html, /https:\/\/codersden.tech\/my-certificates\?award=CERT-DEMO/);
  }
  const { html } = renderAwardMail({
    studentName: '<unsafe>',
    customTitle: '<svg>',
    category: 'custom',
    courseName: '<b>',
    certCode: 'A&B',
    issuedAt: Date.now(),
  });
  assert.ok(html.includes('&lt;unsafe&gt;') && !html.includes('<svg>') && html.includes('A%26B'));
});
test('six independent layouts keep the learner, achievement and action as readable HTML', () => {
  const kinds = ['completion', 'excellent', 'course', 'project', 'contest', 'pcap_module'];
  const structures = new Set();
  for (const k of kinds) {
    const { html } = sampleMail(k);
    assert.ok(html.includes('/awards/' + k + '-v2.png'));
    const body = html.split('<body')[1].replace(/<img[^>]+>/g, '');
    assert.match(body, /Nguyễn Minh Anh/);
    assert.match(body, /CERT-DEMO-2026-001/);
    assert.equal((body.match(/<a href=|<a class=/g) || []).length, 1);
    structures.add((body.match(/<[a-z0-9]+/g) || []).join(' '));
  }
  assert.equal(structures.size, 6);
  assert.match(sampleMail('contest').html, /Giải Nhì/);
});
