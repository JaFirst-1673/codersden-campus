// Serve PDF.js's standalone worker unchanged: CRA's Babel processing can
// otherwise introduce machine-local imports into this module worker.
const fs = require('node:fs');
const path = require('node:path');
const { version } = require('pdfjs-dist/package.json');
const directory = path.resolve(__dirname, '../public/pdfjs');
fs.mkdirSync(directory, { recursive: true });
fs.copyFileSync(
  require.resolve('pdfjs-dist/build/pdf.worker.min.mjs'),
  path.join(directory, `pdf.worker-${version}.min.mjs`)
);
console.log(`Prepared standalone PDF worker ${version}`);
