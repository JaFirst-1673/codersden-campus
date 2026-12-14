const { fork } = require('node:child_process');
const { join } = require('node:path');

const failed = () => ({ ok: false, output: '' });

function openSandbox() {
  const child = fork(join(__dirname, 'codeSandboxChild.cjs'), [], {
    env: {},
    execArgv: ['--wasm-max-mem-pages=4096', '--max-old-space-size=96'],
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    serialization: 'advanced',
  });
  let pending = null;
  let closed = false;

  function close() {
    closed = true;
    if (!child.killed) child.kill('SIGKILL');
  }

  function finish(result, error) {
    const request = pending;
    if (!request) return;
    pending = null;
    clearTimeout(request.timer);
    if (error) request.reject(error);
    else request.resolve(result);
  }

  child.on('error', error => {
    close();
    finish(null, error);
  });
  child.on('exit', (code, signal) => {
    closed = true;
    if (pending?.executingGuest && (signal === 'SIGABRT' || signal === 'SIGKILL')) finish(failed());
    else finish(null, new Error(`Sandbox exited (${code ?? signal})`));
  });
  child.on('message', message => {
    if (!pending) return;
    if (message.ready) {
      pending.executingGuest = true;
      clearTimeout(pending.timer);
      pending.timer = setTimeout(() => {
        close();
        finish(failed());
      }, pending.seconds * 1000);
    } else if (message.error) {
      close();
      finish(null, new Error(`Sandbox execution failed (${message.error})`));
    } else {
      finish(message.result);
    }
  });

  return {
    get closed() { return closed; },
    run(command, seconds) {
      return new Promise((resolve, reject) => {
        const compile = command.type === 'compile';
        const timer = setTimeout(() => {
          close();
          finish(compile ? { compileError: true } : null, compile ? null : new Error('Sandbox start timed out'));
        }, compile ? 25000 : 8000);
        pending = { resolve, reject, timer, seconds };
        child.send(command, error => {
          if (error) {
            close();
            finish(null, error);
          }
        });
      });
    },
    close,
  };
}

async function sandboxJudge({ code, language }, tests, limit) {
  let binary;
  if (language === 'cpp') {
    const compiler = openSandbox();
    try {
      const compiled = await compiler.run({ type: 'compile', code });
      if (compiled.compileError) return tests.map(failed);
      binary = compiled.binary;
    } finally {
      compiler.close();
    }
  }

  const verdicts = [];
  let runner = openSandbox();
  try {
    for (const { input } of tests) {
      if (runner.closed) runner = openSandbox();
      verdicts.push(await runner.run(language === 'python'
        ? { type: 'python', code, input }
        : { type: 'cpp', binary, input }, limit));
    }
  } finally {
    runner.close();
  }
  return verdicts;
}

module.exports = { sandboxJudge };
