const { readFile } = require('node:fs/promises');
const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { gunzipSync } = require('node:zlib');

// Guest programs only receive WASI calls backed by memory and capped streams.
const assets = join(__dirname, 'judge-runtime');
const deployedCpp = join(assets, 'cpp');
const cpp = existsSync(join(deployedCpp, 'shared.js')) ? deployedCpp : join(__dirname, '../public/codeclass/runtime/cpp');
const maxOutput = 100000;
let pythonModule;

function collectOutput() {
  const chunks = [];
  let size = 0;
  return {
    write(bytes) {
      size += bytes.length;
      if (size > maxOutput) throw new Error('Output limit exceeded');
      chunks.push(Buffer.from(bytes));
    },
    text: () => Buffer.concat(chunks).toString('utf8'),
  };
}

async function runPython(code, input, ready) {
  const { WASI, File, OpenFile, ConsoleStdout } = await import('@bjorn3/browser_wasi_shim');
  pythonModule ??= await WebAssembly.compile(gunzipSync(await readFile(join(assets, 'python-3.12.wasm.gz'))));
  const output = collectOutput();
  // -c receives the source as data. The interpreter gets no host env or preopened directories.
  const wasi = new WASI(['python', '-I', '-S', '-B', '-c', code], [], [
    new OpenFile(new File(Buffer.from(input), { readonly: true })),
    new ConsoleStdout(bytes => output.write(bytes)),
    new ConsoleStdout(() => {}),
  ]);
  const instance = await WebAssembly.instantiate(pythonModule, { wasi_snapshot_preview1: wasi.wasiImport });
  ready();
  try {
    return { ok: wasi.start(instance) === 0, output: output.text() };
  } catch {
    return { ok: false, output: '' };
  }
}

async function cppRuntime(hostWrite, compiler = false) {
  const API = require(join(cpp, 'shared.js'));
  const api = new API({
    compileStreaming: async file => WebAssembly.compile(await readFile(join(cpp, file))),
    readBuffer: file => compiler ? readFile(join(cpp, file)) : Buffer.alloc(1024),
    hostWrite,
  });
  await api.ready;
  return { API, api };
}

async function compileCpp(code) {
  const { api } = await cppRuntime(() => {}, true);
  await Promise.all([api.getModule('clang'), api.getModule('lld')]);
  api.memfs.addDirectory('include/bits');
  const headers = 'algorithm array bitset cassert cmath cstdio cstdlib cstring deque functional iomanip iostream iterator limits list map numeric queue set sstream stack string tuple unordered_map unordered_set utility vector';
  api.memfs.addFile('include/bits/stdc++.h', '#pragma once\n' +
    headers.split(' ').map(name => `#include <${name}>`).join('\n'));
  try {
    await api.compile({ input: 'main.cpp', contents: Buffer.from(code).toString('latin1'), obj: 'main.o' });
    await api.link('main.o', 'main.wasm');
  } catch (error) {
    if (error?.constructor?.name === 'ProcExit') return { compileError: true };
    throw error;
  }
  const binary = Buffer.from(api.memfs.getFileContents('main.wasm'));
  if (binary.length > 4 * 1024 * 1024) return { compileError: true };
  return { binary };
}

async function runCpp(binary, input, ready) {
  const output = collectOutput();
  const { API, api } = await cppRuntime((text, descriptor) => {
    if (descriptor === 1) output.write(Buffer.from(text, 'latin1'));
  });
  const module = await WebAssembly.compile(binary);
  if (WebAssembly.Module.imports(module).some(entry => entry.module !== 'wasi_unstable')) {
    return { ok: false, output: '' };
  }
  api.memfs.setStdinStr(Buffer.from(input).toString('latin1'));
  const app = new API.App(module, api.memfs, 'main.wasm');
  await app.ready;
  ready();
  try {
    const nonZeroExit = await app.run();
    return { ok: !nonZeroExit, output: output.text() };
  } catch {
    return { ok: false, output: '' };
  }
}

process.on('message', async ({ type, code, input, binary }) => {
  const ready = () => process.send({ ready: true });
  try {
    const result = type === 'compile' ? await compileCpp(code)
      : type === 'python' ? await runPython(code, input, ready)
      : await runCpp(binary, input, ready);
    process.send({ result });
  } catch (error) {
    process.send({ error: error?.name || 'Error' });
  }
});
