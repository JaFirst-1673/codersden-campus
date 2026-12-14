const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

const root = join(__dirname, '..');
const byRunner = { node: [], jest: [] };
for (const file of [...readdirSync(root), ...readdirSync(join(root, 'proctoring')).map(name => join('proctoring', name))]) {
  if (!/\.test\.[cm]?js$/.test(file)) continue;
  const runner = readFileSync(join(root, file), 'utf8').includes("require('node:test')") ? 'node' : 'jest';
  byRunner[runner].push(file);
}
const run = args => spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' }).status ?? 1;
const native = run(['--test', ...byRunner.node]);
// Firebase Admin loads the ESM-only jose package. Transform just that package
// for the CommonJS tests instead of enabling experimental VM modules.
const jestConfig = {
  testEnvironment: 'node',
  transformIgnorePatterns: ['/node_modules/(?!jose/)'],
  transform: {
    '[/\\\\]node_modules[/\\\\]jose[/\\\\].+\\.js$': [
      'babel-jest', { plugins: ['@babel/plugin-transform-modules-commonjs'] },
    ],
  },
};
const jest = run([require.resolve('jest/bin/jest'), '--config', JSON.stringify(jestConfig), '--runInBand', '--runTestsByPath', ...byRunner.jest]);
process.exitCode = native || jest;
