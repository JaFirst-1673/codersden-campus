const { cpSync } = require('node:fs');
const { join } = require('node:path');

cpSync(join(__dirname, '../../public/codeclass/runtime/cpp'),
  join(__dirname, '../judge-runtime/cpp'), { recursive: true });
