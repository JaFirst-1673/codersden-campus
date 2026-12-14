// Run with node --test scripts/start-campus.test.cjs after npm run build.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const dir = path.resolve(process.env.BUILD_PATH || 'build');
const html = fs.readFileSync(path.join(dir, 'app.html'), 'utf8');
const boot = html.match(/<script>([\s\S]+?)<\/script>/)[1];

test('the application shell authenticates its embedded loader and references existing assets', () => {
  assert.equal(boot, fs.readFileSync(path.join(__dirname, 'start-campus.js'), 'utf8').replace(/\r\n/g, '\n'));
  assert.ok(html.includes("'sha256-" + crypto.createHash('sha256').update(boot).digest('base64') + "'"));
  assert.doesNotMatch(html, /<script [^>]*src=|<link [^>]*rel="stylesheet"/);
  for (const ext of ['js', 'css']) {
    const url = html.match(new RegExp('id="campus-' + ext + '" content="([^"]+)"'))[1];
    assert.match(url, /^\/static\/(css|js)\/main\.[a-f0-9]+\.(css|js)$/);
    assert.ok(fs.statSync(path.join(dir, url)).size > 0);
  }
});

for (const failure of ['css', 'js']) {
  test('the shell stays interactive when ' + failure + ' fails', () => {
    const nodes = { a: {}, p: {}, strong: {} };
    const assets = [];
    let start, reloads = 0;
    const window = {
      location: { reload: () => reloads++ },
      addEventListener(event, callback) {
        assert.equal(event, 'load');
        start = callback;
      },
    };
    const document = {
      getElementById: id => id === 'campus-start' ? { querySelector: selector => nodes[selector] } : { content: id },
      createElement: tag => ({ tag }),
      head: { appendChild: node => assets.push(node) },
    };
    vm.runInNewContext(boot, { window, document, setTimeout: callback => callback() });
    assert.deepEqual(assets, []);
    start();
    assert.deepEqual(assets.map(node => node.rel), ['preload', 'stylesheet']);
    if (failure === 'js') {
      assets[1].onload();
      assert.equal(assets[2].src, 'campus-js');
    }
    assets.at(-1).onerror();
    assert.match(nodes.strong.textContent, /Chưa thể mở/);
    assert.equal(reloads, 0);
    nodes.a.onclick({ preventDefault() {} });
    assert.equal(reloads, 1);
  });
}
