// Keep one generation of hashed files available for tabs opened before deployment.
// Only the previous manifest is copied, so earlier releases don't accumulate.
const fs = require('node:fs');
const path = require('node:path');
const build = path.resolve(__dirname, '../build');
const cache = path.resolve(__dirname, '../node_modules/.cache/campus-previous');
const manifest = path.join(build, 'asset-manifest.json');
const save = process.argv[2] === 'save';
if (save && fs.existsSync(manifest)) {
  fs.rmSync(cache, { recursive: true, force: true });
  for (const url of Object.values(JSON.parse(fs.readFileSync(manifest, 'utf8')).files)) {
    if (!/^\/static\/(js|css|media)\/[\w.-]+\.[a-f0-9]{8,}(?:\.chunk)?\.[\w]+$/.test(url) || url.endsWith('.map')) continue;
    for (const suffix of ['', '.LICENSE.txt']) {
      const file = path.join(build, url + suffix);
      if (!fs.existsSync(file)) continue;
      const target = path.join(cache, url + suffix);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(file, target);
    }
  }
} else if (!save && fs.existsSync(cache)) {
  fs.cpSync(cache, build, { recursive: true, force: false });
}
