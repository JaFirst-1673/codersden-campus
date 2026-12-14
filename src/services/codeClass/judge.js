/* eslint-env es2020 */
import { loadCodeFrame } from './frame';
import { checkContestOutput } from './contestOutput';
const MAX_TESTS = 30;
export const MAX_CASE_CHARS = 12000;
export const MAX_SAMPLE_EXPLANATION_CHARS = 4000;
export const MAX_SUITE_CHARS = 90000;
const MAX_PRACTICE_INPUT = 8 * 1024 * 1024;
const MAX_PRACTICE_SUITE = 32 * 1024 * 1024;

export function codeClassSuite(value, fullPractice = false) {
    const tests = value?.tests;
    const time = Number(value?.time ?? 2);
    if (!Array.isArray(tests) || !tests.length || tests.length > MAX_TESTS || !Number.isFinite(time) || time < 0.1 || time > 10) {
        throw new Error('Cần 1–30 testcase và thời gian từ 0,1 đến 10 giây.');
    }
    let size = 0;
    for (const test of tests) {
        if (typeof test?.input !== 'string' || typeof test?.output !== 'string' ||
            test.input.length > (fullPractice ? MAX_PRACTICE_INPUT : MAX_CASE_CHARS) ||
            test.output.length > (fullPractice ? 97500 : MAX_CASE_CHARS)) {
            throw new Error(fullPractice ? 'Testcase vượt kích thước bộ chạy hỗ trợ.' : 'Mỗi input và output phải là văn bản, tối đa 12.000 ký tự.');
        }
        if (test.explanation !== undefined && (typeof test.explanation !== 'string' ||
            test.explanation.length > MAX_SAMPLE_EXPLANATION_CHARS)) {
            throw new Error('Giải thích ví dụ phải là văn bản, tối đa 4.000 ký tự.');
        }
        size += test.input.length + test.output.length;
    }
    if (size > (fullPractice ? MAX_PRACTICE_SUITE : MAX_SUITE_CHARS)) throw new Error('Bộ testcase vượt kích thước cho phép.');
    return { time, tests: tests.map(({ input, output, explanation }) => ({ input, output, ...(explanation?.trim() && { explanation: explanation.trim() }) })) };
}

export async function expandPracticeSuite(suite, signal) {
    const tests = [];
    let total = 0;
    for (const { input, inputGzip, output } of suite.tests) {
        signal.throwIfAborted();
        let text = input;
        if (inputGzip) {
            const compressed = Uint8Array.from(atob(inputGzip), char => char.charCodeAt(0));
            const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
            const decoder = new TextDecoder();
            let size = 0;
            text = '';
            try {
                while (true) {
                    signal.throwIfAborted();
                    const { done, value } = await reader.read();
                    if (done) break;
                    size += value.byteLength;
                    if (size > MAX_PRACTICE_INPUT) throw new Error('Input testcase vượt 8 MB.');
                    text += decoder.decode(value, { stream: true });
                }
                text += decoder.decode();
            } finally {
                await reader.cancel();
            }
        }
        total += text.length + output.length;
        if (total > MAX_PRACTICE_SUITE) throw new Error('Bộ testcase vượt kích thước cho phép.');
        tests.push({ input: text, output });
    }
    return codeClassSuite({ time: suite.time, tests }, true);
}

export function importCodeClassSuite(json) {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    const problem = data?.problem || data;
    const suite = codeClassSuite(Array.isArray(data) ? { tests: data } : { tests: data?.tests, time: data?.time ?? problem?.time });
    const title = typeof problem?.tenBai === 'string' ? problem.tenBai.trim().slice(0, 150) : '';
    const description = typeof problem?.deBai === 'string' ? problem.deBai.trim().slice(0, 50000) : '';
    return { ...suite, title, description };
}

const normalized = text => text.trim().split(/\s+/).join(' ');
const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
export function compareOutput(actual, expected, floatTolerance = false) {
    const found = normalized(actual);
    const wanted = normalized(expected);
    if (found === wanted) return true;
    if (!floatTolerance) return false;
    const tokens = found.split(' ');
    const expectedTokens = wanted.split(' ');
    return tokens.length === expectedTokens.length && tokens.every((token, index) => {
        const target = expectedTokens[index];
        if (token === target) return true;
        if (!decimal.test(token) || !decimal.test(target)) return false;
        // Keep large integer tokens exact rather than comparing rounded doubles.
        if (!/[.e]/i.test(token) && !/[.e]/i.test(target)) return false;
        return Math.abs(Number(token) - Number(target)) <= 0.000001;
    });
}

function checkEqualLandCuts(test, result) {
    const tokens = result.trim().split(/\s+/);
    if (test.output.trim() === 'NO') return tokens.length === 1 && tokens[0] === 'NO';
    const [verdict, axis1, at1, axis2, at2] = tokens;
    if (tokens.length !== 5 || verdict !== 'YES' || ![axis1, axis2].every(axis => ['N', 'D'].includes(axis))
        || ![at1, at2].every(index => /^\d{1,4}$/.test(index))) return false;
    const [n, m, ...land] = test.input.trim().split(/\s+/).map(Number);
    const first = Number(at1);
    const second = Number(at2);
    if (first < 1 || first >= (axis1 === 'N' ? n : m) || second < 1 || second >= (axis2 === 'N' ? n : m)
        || (axis1 === axis2 && first === second)) return false;
    const parts = [0, 0, 0, 0];
    land.forEach((value, index) => {
        const row = Math.floor(index / m);
        const column = index % m;
        const a = (axis1 === 'N' ? row : column) < first ? 0 : 1;
        const b = (axis2 === 'N' ? row : column) < second ? 0 : 1;
        parts[2 * a + b] += value;
    });
    const [a, b, c, d] = parts;
    return ((axis1 !== axis2 || second > first) && a + b === c && c === d) ||
        ((axis1 !== axis2 || second < first) && c + d === a && a === b);
}

// The exam accepts any bounded pair whose sum is a multiple of k.
export function checkBoundedMultiplePair(input, output) {
    const values = input.trim().split(/\s+/);
    const integers = /^[+-]?\d{1,16}$/;
    if (values.length !== 5 || !values.every(value => integers.test(value))) return false;
    const [a, b, c, d, k] = values.map(BigInt);
    if (k < 1n || a > b || c > d) return false;
    const tokens = output.trim().split(/\s+/);
    if (tokens.length === 1 && tokens[0] === '-1') {
        // BigInt division truncates toward zero, so only positive sums need an offset.
        const lower = a + c;
        const firstMultiple = ((lower > 0n ? lower + k - 1n : lower) / k) * k;
        return firstMultiple > b + d;
    }
    if (tokens.length !== 2 || !tokens.every(value => integers.test(value))) return false;
    const [x, y] = tokens.map(BigInt);
    return a <= x && x <= b && c <= y && y <= d && (x + y) % k === 0n;
}

function runnerDocument(origin) {
    const runtime = `${origin}/codeclass/runtime/`;
    // The opaque frame only loads the version of the WASM runtime served by this site.
    return `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' ${runtime}; worker-src blob:; connect-src ${runtime};">
<script>
let worker;
const channel = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
addEventListener('message', ({ source, data }) => {
    if (source !== parent || !data) return;
    if (data.type === 'prepare' && !worker) {
        const script = 'importScripts(' + JSON.stringify(${JSON.stringify(runtime + 'worker.js?v=2')}) + ')';
        const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
        worker = new Worker(url);
        URL.revokeObjectURL(url);
        worker.onmessage = event => {
            if (event.data?.channel === channel) parent.postMessage(event.data.payload, '*');
        };
        worker.onerror = () => parent.postMessage({ type: 'failure', verdict: 'JE', error: 'Không tải được trình chạy.' }, '*');
    }
    if (data.type === 'stop') { worker?.terminate(); return; }
    worker?.postMessage({ ...data, base: ${JSON.stringify(origin)}, ...(data.type === 'prepare' ? { channel } : {}) });
});
parent.postMessage({ type: 'sandbox-ready' }, '*');
</script>`;
}

function runCase({ language, source, input, time, binary, signal, onCompile }) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) { reject(signal.reason); return; }
        const frame = document.createElement('iframe');
        frame.hidden = true;
        const disposeFrame = loadCodeFrame(frame, runnerDocument(window.location.origin));
        frame.title = 'Trình chạy CodeClass';
        let timer;
        function finish(result, error) {
            clearTimeout(timer);
            window.removeEventListener('message', receive);
            signal.removeEventListener('abort', stop);
            frame.contentWindow?.postMessage({ type: 'stop' }, '*');
            disposeFrame();
            frame.remove();
            if (error) reject(error);
            else resolve(result);
        }
        const stop = () => finish(null, signal.reason || new DOMException('Đã dừng', 'AbortError'));
        function deadline(ms, verdict, error) {
            clearTimeout(timer);
            timer = setTimeout(() => finish({ verdict, output: '', error }), ms);
        }
        function receive(event) {
            if (event.source !== frame.contentWindow || event.origin !== 'null' || !event.data) return;
            const data = event.data;
            switch (data.type) {
                case 'sandbox-ready':
                    frame.contentWindow.postMessage({ type: 'prepare', language, source, binary }, '*');
                    break;
                case 'phase':
                    deadline(60000, 'JE', 'Biên dịch quá lâu trên thiết bị.');
                    break;
                case 'compiled':
                    onCompile(data.binary);
                    break;
                case 'ready':
                    deadline(time * 1000, 'TLE', 'Vượt giới hạn thời gian.');
                    frame.contentWindow.postMessage({ type: 'run', input }, '*');
                    break;
                case 'result':
                case 'failure':
                    finish({
                        verdict: ['OK', 'CE', 'RE', 'JE'].includes(data.verdict) ? data.verdict : 'JE',
                        output: String(data.output || '').slice(0, 100000),
                        error: String(data.error || '').slice(0, 4000),
                    });
                    break;
                default:
            }
        }
        window.addEventListener('message', receive);
        signal.addEventListener('abort', stop, { once: true });
        deadline(90000, 'JE', 'Chưa tải được trình chạy. Hãy kiểm tra kết nối rồi thử lại.');
        document.body.append(frame);
    });
}

function validateSource(language, source) {
    if (!['python', 'cpp'].includes(language) || typeof source !== 'string' || !source.trim() || source.length > 50000) {
        throw new Error('Mã nguồn phải có từ 1 đến 50.000 ký tự.');
    }
}

export async function runCodeClassInput({ language, source, input, time = 2, signal }) {
    validateSource(language, source);
    codeClassSuite({ time, tests: [{ input, output: '' }] });
    return runCase({ language, source, input, time, signal, onCompile: () => {} });
}

export async function judgeCodeClass({ language, source, suite, checker, floatTolerance = false, fullPractice = false,
    signal = new AbortController().signal, onProgress, onResult }) {
    validateSource(language, source);
    const { tests, time } = codeClassSuite(suite, fullPractice);
    const results = [];
    let binary;
    const onCompile = value => { binary = value; };
    for (const [index, test] of tests.entries()) {
        onProgress?.(index + 1, tests.length);
        const run = await runCase({ language, source, input: test.input, time, binary, signal, onCompile });
        let verdict = run.verdict;
        if (verdict === 'OK') {
            const accepted = checker === 'bounded-multiple-pair'
                ? checkBoundedMultiplePair(test.input, run.output)
                : checker === 'equal-land-cuts' ? checkEqualLandCuts(test, run.output)
                    : checkContestOutput(checker, test, run.output) ?? compareOutput(run.output, test.output, floatTolerance);
            verdict = accepted ? 'AC' : 'WA';
        }
        results.push({ ...run, verdict });
        onResult?.(results[results.length - 1], index, tests.length);
        if (verdict === 'CE' || verdict === 'JE') break;
    }
    const passed = results.filter(result => result.verdict === 'AC').length;
    return { results, passed, total: tests.length, score: Math.round(100 * passed / tests.length) };
}
