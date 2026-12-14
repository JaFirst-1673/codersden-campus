import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Tabs, message } from 'antd';
import { CaretRightOutlined, CodeOutlined, CopyOutlined, StopOutlined } from '@ant-design/icons';
import Editor, { monaco } from './monacoSetup';
import { expandPracticeSuite, judgeCodeClass, MAX_CASE_CHARS, runCodeClassInput } from '../services/codeClass/judge';
import { CODE_LANGUAGES, codeProblemLanguages, submittedSource } from '../utils/codeProblem';
import { palette } from '../theme/designSystem';
import '../styles/codeClass.css';

monaco.editor.defineTheme('codersden-contest', {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {
        'editor.background': palette.surface,
        'editor.foreground': palette.text,
        'editorLineNumber.foreground': palette.muted,
        'editorLineNumber.activeForeground': palette.primaryHover,
        'editor.lineHighlightBackground': palette.subtle,
        'editor.selectionBackground': palette.primarySoft,
        'editorCursor.foreground': palette.primaryHover,
    },
});

const verdictLabels = { AC: 'Đạt', WA: 'Sai kết quả', CE: 'Lỗi biên dịch', RE: 'Lỗi khi chạy', TLE: 'Quá thời gian', JE: 'Lỗi bộ chạy' };

function CaseText({ value, label, index }) {
    const long = value.length > MAX_CASE_CHARS;
    function download() {
        const url = URL.createObjectURL(new Blob([value], { type: 'text/plain;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `test-${index + 1}-${label}.txt`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return <><pre>{value.slice(0, MAX_CASE_CHARS) || '(trống)'}</pre>
        {long && <Button size="small" onClick={download}>Tải {label} đầy đủ</Button>}</>;
}

export default function CodeClassEditor({ value, onChange, suite, loadPracticeSuite, problem = {}, starterCode, readOnly = false, disabled = false, restrictClipboard = false, allowSourceCopy = false, title = 'Mã nguồn', id, onTestScore }) {
    const languages = readOnly ? CODE_LANGUAGES : codeProblemLanguages(problem);
    const [selected, setSelected] = useState(codeProblemLanguages(problem)[0].value);
    const savedLanguage = submittedSource(problem, value, readOnly).language;
    const language = languages.find(option => option.value === (savedLanguage || selected))?.value || languages[0].value;
    const template = lang => problem.starterCodes?.[lang] ?? (lang === 'python' ? starterCode : undefined) ?? '';
    const source = typeof value?.[language] === 'string' ? value[language] : typeof value === 'string' ? value : template(language);
    const [practiceSuite, setPracticeSuite] = useState(null);
    const visibleSuite = loadPracticeSuite && practiceSuite ? practiceSuite : suite;
    const testCount = visibleSuite?.tests?.length || 0;
    const [input, setInput] = useState(suite?.tests?.[0]?.input ?? '');
    const [stdout, setStdout] = useState(null);
    const [consoleTab, setConsoleTab] = useState(testCount || readOnly || loadPracticeSuite ? 'tests' : 'input');
    const [caseIndex, selectCase] = useState(0);
    const buffers = useRef({});
    const editorRef = useRef(null);
    const execution = useRef(null);
    const [messageApi, messageHolder] = message.useMessage();
    const [progress, setProgress] = useState('');
    const [outcome, setOutcome] = useState(null);
    const [caseResults, setCaseResults] = useState([]);
    const [error, setError] = useState('');
    useEffect(() => () => execution.current?.abort(), []);
    useEffect(() => {
        if (disabled) execution.current?.abort('user-stop');
    }, [disabled]);
    function edit(nextLanguage, code) {
        if (readOnly || disabled) return;
        buffers.current[nextLanguage] = code;
        setOutcome(null);
        setCaseResults([]);
        setStdout(null);
        setError('');
        onChange?.({ [nextLanguage]: code });
    }
    async function run(custom = false) {
        if (execution.current || disabled) return;
        setConsoleTab(custom ? 'input' : 'tests');
        const controller = new AbortController();
        execution.current = controller;
        setError('');
        setOutcome(null);
        setCaseResults([]);
        setStdout(null);
        setProgress('Đang tải trình chạy…');
        try {
            if (custom) {
                const result = await runCodeClassInput({ language, source, input, time: suite?.time, signal: controller.signal });
                if (!controller.signal.aborted) setStdout(result);
            } else {
                let runningSuite = suite;
                if (loadPracticeSuite) {
                    setProgress('Đang tải bộ testcase đầy đủ…');
                    runningSuite = await expandPracticeSuite(await loadPracticeSuite(), controller.signal);
                    if (controller.signal.aborted) return;
                    setPracticeSuite(runningSuite);
                    selectCase(0);
                }
                const result = await judgeCodeClass({ language, source, suite: runningSuite, fullPractice: Boolean(loadPracticeSuite),
                    checker: problem.outputChecker, floatTolerance: problem.floatTolerance, signal: controller.signal,
                    onProgress: (index, count) => setProgress(`Đang chạy test ${index}/${count}…`),
                    onResult: result => { if (!controller.signal.aborted) setCaseResults(rows => [...rows, result]); } });
                if (!controller.signal.aborted) {
                    setOutcome(result);
                    if (!result.results.some(item => item.verdict === 'JE')) onTestScore?.(result);
                    selectCase(Math.max(0, result.results.findIndex(item => item.verdict !== 'AC')));
                }
            }
        } catch (failure) {
            if (!controller.signal.aborted) setError(failure.message);
        } finally {
            execution.current = null;
            if (!controller.signal.aborted || controller.signal.reason === 'user-stop') setProgress('');
        }
    }
    function blockTransfer(event) {
        event.preventDefault();
        event.stopPropagation();
    }
    async function copySource() {
        try {
            await navigator.clipboard.writeText(source);
            messageApi.success('Đã sao chép mã nguồn.');
        } catch {
            const editor = editorRef.current;
            const range = editor?.getModel()?.getFullModelRange();
            if (range) {
                editor.setSelection(range);
                editor.focus();
                messageApi.info('Đã chọn mã nguồn. Nhấn Ctrl+C hoặc ⌘C để sao chép.');
            } else {
                messageApi.error('Chưa sao chép được mã nguồn. Vui lòng thử lại.');
            }
        }
    }
    const canRun = !disabled && !progress && Boolean(source.trim());
    const activeResult = caseResults[caseIndex];
    const selectedTest = visibleSuite?.tests?.[caseIndex];
    const caseDetails = selectedTest && [
        ['STDIN', selectedTest.input],
        [problem.outputChecker === 'bounded-multiple-pair' ? 'Một đáp án hợp lệ' : 'Kết quả mong đợi', selectedTest.output],
        ...(activeResult ? [['STDOUT', activeResult.output]] : []),
    ];
    const testsPanel = <div className="codeclass-results">
        {outcome && <div className="codeclass-score" data-complete={outcome.passed === outcome.total}>
            <strong role="status">{outcome.passed}/{outcome.total} testcase đạt · {outcome.score}/100</strong>
            <progress aria-label="Tỷ lệ testcase đạt" value={outcome.passed} max={outcome.total} />
        </div>}
        {testCount ? <>
            <div className="codeclass-case-nav" role="group" aria-label="Chọn testcase">
                {visibleSuite.tests.map((_, index) => {
                    const result = caseResults[index];
                    return <button key={index} type="button" aria-pressed={caseIndex === index}
                        aria-label={`Test ${index + 1}${result ? ` · ${verdictLabels[result.verdict]}` : ''}`}
                        onClick={() => selectCase(index)}>
                        <span>{String(index + 1).padStart(2, '0')}</span>
                        {result && <span className="codeclass-case-verdict" data-verdict={result.verdict}>{result.verdict}</span>}
                    </button>;
                })}
            </div>
            {activeResult && <p className="codeclass-case-status">{verdictLabels[activeResult.verdict]}</p>}
            {activeResult?.error && <pre className="codeclass-diagnostic">{activeResult.error}</pre>}
            {caseDetails && <dl className="codeclass-io-grid">{caseDetails.map(([label, value]) =>
                <div key={label}><dt>{label}</dt><dd>{loadPracticeSuite
                    ? <CaseText value={value} label={label} index={caseIndex} />
                    : <pre>{value || '(trống)'}</pre>}</dd></div>)}</dl>}
            {selectedTest?.explanation?.trim() && <div className="codeclass-example-explanation">
                <strong>Giải thích</strong>
                <p>{selectedTest.explanation}</p>
            </div>}
        </> : <p>{loadPracticeSuite ? 'Bấm chạy để tải bộ testcase.' : 'Chưa có testcase.'}</p>}
        {outcome && outcome.results.length < outcome.total && <p>Các test còn lại chưa chạy.</p>}
    </div>;
    const inputPanel = <div className="codeclass-results">
        <div className="codeclass-io-grid">
            <label className="codeclass-custom-input"><strong>STDIN</strong>
                <Input.TextArea aria-label="STDIN tự nhập" className="codeclass-mono" rows={4} maxLength={MAX_CASE_CHARS}
                    value={input} disabled={disabled || Boolean(progress)} onChange={event => { setInput(event.target.value); setStdout(null); }} />
            </label>
            <div className="codeclass-custom-output"><strong>STDOUT</strong>
                <pre>{stdout ? stdout.output || '(trống)' : 'Chưa có kết quả'}</pre>
            </div>
        </div>
        {stdout && stdout.verdict !== 'OK' && <p role="status">{verdictLabels[stdout.verdict]}</p>}
        {stdout?.error && <pre className="codeclass-diagnostic">{stdout.error}</pre>}
        <div className="codeclass-actions">
            <Button size="small" disabled={!canRun} icon={<CaretRightOutlined aria-hidden="true" />} onClick={() => run(true)}>Chạy input</Button>
        </div>
    </div>;
    return <section id={id} className="codeclass-editor codeclass-skin" aria-label={title}
        onCopyCapture={restrictClipboard ? blockTransfer : undefined}
        onPasteCapture={restrictClipboard ? blockTransfer : undefined}
        onDropCapture={restrictClipboard ? blockTransfer : undefined}
        onBeforeInputCapture={restrictClipboard ? event => {
            if (['insertFromPaste', 'insertFromDrop'].includes(event.nativeEvent.inputType)) blockTransfer(event);
        } : undefined}>
        {messageHolder}
        <div className="codeclass-toolbar">
            <span className="codeclass-file"><CodeOutlined aria-hidden="true" /> {language === 'cpp' ? 'main.cpp' : 'main.py'}</span>
            <div className="codeclass-actions">
                <div className="cc-languages" role="group" aria-label="Ngôn ngữ lập trình">
                    {languages.filter(option => !readOnly || option.value === language).map(({ value: next, label }) =>
                        <button type="button" key={next} aria-pressed={language === next}
                            disabled={readOnly || disabled || Boolean(progress) || languages.length === 1}
                            title={languages.length === 1 ? 'Đề chỉ cho phép ' + label : label}
                            onClick={() => {
                                if (language === next) return;
                                buffers.current[language] = editorRef.current?.getValue() ?? source;
                                setSelected(next);
                                edit(next, buffers.current[next] ?? template(next));
                            }}>{label}</button>)}
                </div>
                {allowSourceCopy && !restrictClipboard && <Button aria-label="Sao chép mã" icon={<CopyOutlined aria-hidden="true" />} disabled={!source.length} onClick={copySource}>
                    Sao chép mã
                </Button>}
                {progress && <Button aria-label="Dừng chạy" icon={<StopOutlined />} onClick={() => execution.current?.abort('user-stop')}>Dừng</Button>}
                {(testCount > 0 || loadPracticeSuite) && !(readOnly && problem.manualGrading) && <Button type={readOnly ? 'default' : 'primary'}
                    icon={<CaretRightOutlined />} disabled={!canRun} onClick={() => run()}>
                    {loadPracticeSuite ? `Chạy tất cả ${problem.practiceTestCount} testcase` : readOnly ? 'Kiểm tra testcase' : 'Chạy testcase'}
                </Button>}
            </div>
        </div>
        <div className="codeclass-editor-surface" data-read-only={readOnly}>
            <Editor height="100%" language={language} value={source} theme="codersden-contest"
                onMount={editor => { editorRef.current = editor; }}
                onChange={code => edit(language, code || '')}
                options={{ ariaLabel: title, readOnly: readOnly || disabled || Boolean(progress), minimap: { enabled: false },
                    scrollBeyondLastLine: false, automaticLayout: true, padding: { top: 10 }, dragAndDrop: !restrictClipboard,
                    dropIntoEditor: { enabled: !restrictClipboard }, fontSize: 14, tabSize: 4, wordWrap: 'on' }} />
        </div>
        <div className="codeclass-console">
            <div className="codeclass-run-status" aria-live="polite">
                {progress && <p role="status">{progress}</p>}
                {error && <Alert type="error" showIcon message={error} />}
            </div>
            <Tabs size="small" activeKey={consoleTab} onChange={setConsoleTab}
                items={[
                    ...(testCount || readOnly || loadPracticeSuite ? [{ key: 'tests', label: readOnly || loadPracticeSuite ? 'Testcase' : 'Test mẫu', children: testsPanel }] : []),
                    ...(!readOnly ? [{ key: 'input', label: 'Chạy tùy chỉnh', children: inputPanel }] : []),
                ]} />
        </div>
    </section>;
}
