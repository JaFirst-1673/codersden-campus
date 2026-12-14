import { loadCodeFrame } from '../services/codeClass/frame';
import { prepareContentHtml } from '../utils/prepareContentHtml';
/* --- File: src/components/CodePlayground.js (UPGRADED v2.0) --- */
import React, { useState, useEffect, useRef } from 'react';
import { Typography, Space, Spin, Tooltip, Tag } from 'antd';
import {
    PlayCircleOutlined, Html5Outlined, BgColorsOutlined, JavaScriptOutlined, ReloadOutlined,
    MacCommandOutlined, CheckCircleFilled, CloseCircleFilled, ClearOutlined,
} from '@ant-design/icons';
import {
    CodeOutlined, FileTextOutlined, GlobalOutlined, ConsoleSqlOutlined,
} from '../theme/outlinedIcons';

import Editor from './monacoSetup';
import './monacoWeb';
import { useTheme } from '../context/ThemeContext';

const { Text } = Typography;

const EXECUTE_API_URL = "https://emkc.org/api/v2/piston/execute";

// ─── DESIGN TOKENS ────────────────────────────────────────────────────────────
const T = {
    chrome: 'var(--playground-chrome)',
    surface: 'var(--playground-surface)',
    text: 'var(--playground-ink)',
    textMuted: 'var(--playground-muted)',
    border: 'var(--playground-border)',
    accent: 'var(--playground-accent)',
    success: 'var(--playground-success)',
    error: 'var(--playground-error)',
};

// ─── CSS ──────────────────────────────────────────────────────────────────────
const CP_CSS = `
    .cp-root * { box-sizing: border-box; }
    @keyframes cpPulse { 0%,100% { opacity:1; } 50% { opacity:0.5; } }
    @keyframes cpSpin   { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    @keyframes cpFadeIn { from { opacity:0; transform: translateY(6px); } to { opacity:1; transform: translateY(0); } }

    .cp-file-tabs { flex-wrap: wrap; gap: 4px; }
    .cp-tab {
        display: flex; align-items: center; gap: 7px;
        padding: 8px 16px; border-radius: 10px 10px 0 0;
        font-size: 13px; font-weight: 600; cursor: pointer;
        transition: all 0.18s; border: none; margin-right: 4px;
        background: transparent; color: ${T.textMuted};
    }
    .cp-tab:hover:not(.cp-tab-active) { background: ${T.surface}; color: ${T.text}; }
    .cp-tab-active { background: ${T.surface} !important; color: ${T.text} !important; box-shadow: inset 0 2px 0 var(--accent, ${T.accent}); }

    .cp-run-btn {
        background: var(--cd-blue);
        border: none; color: #fff; font-weight: 800;
        border-radius: 10px; cursor: pointer; transition: all 0.2s;
        display: inline-flex; align-items: center; gap: 8px;
        box-shadow: var(--cd-shadow);
    }
    .cp-run-btn:hover:not(:disabled) { background: var(--cd-blue-hover); }
    .cp-run-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .cp-run-btn.running { background: #475569; box-shadow: none; }

    .cp-icon-btn {
        width: 32px; height: 32px; border-radius: 8px;
        display: flex; align-items: center; justify-content: center;
        background: transparent; border: none; cursor: pointer;
        color: ${T.textMuted}; transition: all 0.18s;
    }
    .cp-icon-btn:hover { background: ${T.chrome}; color: ${T.text}; }

    .cp-live-dot { width: 7px; height: 7px; border-radius: 50%; background: ${T.success}; animation: cpPulse 2s infinite; box-shadow: 0 0 6px ${T.success}; }

    .cp-terminal::-webkit-scrollbar { width: 8px; }
    .cp-terminal::-webkit-scrollbar-track { background: ${T.surface}; }
    .cp-terminal::-webkit-scrollbar-thumb { background: #334155; border-radius: 10px; }
    .cp-terminal::-webkit-scrollbar-thumb:hover { background: #475569; }

    .cp-spinner {
        width: 14px; height: 14px; border-radius: 50%;
        border: 2px solid rgba(255,255,255,0.25); border-top-color: #fff;
        animation: cpSpin 0.7s linear infinite;
    }

    .cp-fade { animation: cpFadeIn 0.3s ease both; }

    .cp-tc-pill {
        display: inline-flex; align-items: center; gap: 5px;
        padding: 3px 10px; border-radius: 20px; font-size: 11px; font-weight: 700;
    }

    @media (max-width: 768px) {
        .cp-split { flex-direction: column !important; height: auto !important; }
        .cp-split-pane { width: 100% !important; height: 360px !important; }
    }
`;

// ─── TRAFFIC LIGHTS ───────────────────────────────────────────────────────────
const TrafficLights = () => (
    <div style={{ display: 'flex', gap: 6, marginRight: 14 }}>
        {['#ef4444', '#f59e0b', '#10b981'].map((c, i) => <div key={i} style={{ width: 11, height: 11, borderRadius: '50%', background: c }} />)}
    </div>
);

function WebPreview({ html }) {
    const ref = useRef(null);
    useEffect(() => loadCodeFrame(ref.current, html), [html]);
    return <iframe ref={ref} title="preview" style={{ width: '100%', height: '100%', border: 'none' }} sandbox="allow-scripts" />;
}

const CodePlayground = ({ mode = 'web', value = {}, onChange, readOnly = false }) => {
    const safeValue = value || {};

    const [html, setHtml] = useState(safeValue.html || '');
    const [css, setCss]   = useState(safeValue.css || '');
    const [js, setJs]     = useState(safeValue.js || '');
    const [pythonCode, setPythonCode] = useState(safeValue.python || '');

    const [srcDoc, setSrcDoc]         = useState('');
    const [pythonOutput, setPythonOutput] = useState('');
    const [outputStatus, setOutputStatus] = useState('idle'); // idle | running | success | error
    const [isRunning, setIsRunning]   = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const { isDark } = useTheme();
    const [activeTab, setActiveTab]   = useState('html');
    const [execTime, setExecTime]     = useState(null);

    const monacoRef = useRef(null);

    const handleEditorDidMount = (editor, monacoInstance) => {
        monacoRef.current = monacoInstance;
        if (mode === 'web') {
            monacoInstance.languages.registerCompletionItemProvider('html', {
                provideCompletionItems: () => ({
                    suggestions: [{
                        label: '!',
                        kind: monacoInstance.languages.CompletionItemKind.Snippet,
                        insertText: '<!DOCTYPE html>\n<html lang="en">\n<head>\n\t<meta charset="UTF-8">\n\t<title>Document</title>\n</head>\n<body>\n\t$0\n</body>\n</html>',
                        insertTextRules: monacoInstance.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                        documentation: 'HTML5 Boilerplate',
                    }],
                }),
            });
        }
    };

    // Auto preview (web)
    useEffect(() => {
        if (mode !== 'web') return;
        const t = setTimeout(() => {
            setSrcDoc(prepareContentHtml(`
                <!DOCTYPE html><html><head><style>
                    body { font-family: 'Inter', sans-serif; margin: 0; padding: 16px; color: #333; }
                    ${css}
                </style></head><body>
                    ${html}
                    <script>
                        try { ${js} } catch (err) {
                            document.body.innerHTML += '<div style="color:#dc2626; background:#fee2e2; padding:12px; margin-top:20px; border-radius:8px; border-left:4px solid #ef4444; font-family: monospace;"><strong>JS Error:</strong> '+err+'</div>';
                        }
                    </script>
                </body></html>
            `));
            if (onChange) onChange({ html, css, js });
        }, 800);
        return () => clearTimeout(t);
    }, [html, css, js, mode, onChange, refreshKey]);

    // Auto save (python)
    useEffect(() => {
        if (mode !== 'python' || !onChange) return;
        const t = setTimeout(() => onChange({ python: pythonCode }), 500);
        return () => clearTimeout(t);
    }, [pythonCode, mode, onChange]);

    const runPython = async () => {
        if (!pythonCode.trim()) return;
        setIsRunning(true);
        setOutputStatus('running');
        setPythonOutput('');
        const start = Date.now();
        try {
            const res = await fetch(EXECUTE_API_URL, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ language: 'python', version: '3.10.0', files: [{ content: pythonCode }] }),
            });
            const data = await res.json();
            setExecTime(Date.now() - start);
            if (data.run) {
                const out = data.run.output || 'Chương trình kết thúc (Không có output).';
                setPythonOutput(out);
                setOutputStatus(data.run.code === 0 ? 'success' : 'error');
            } else {
                setPythonOutput('Error: Could not execute code.');
                setOutputStatus('error');
            }
        } catch (err) {
            setPythonOutput('Connection Error: ' + err.message);
            setOutputStatus('error');
            setExecTime(Date.now() - start);
        } finally { setIsRunning(false); }
    };

    const handleReloadPreview = () => setRefreshKey(p => p + 1);
    const handleClearTerminal = () => { setPythonOutput(''); setOutputStatus('idle'); setExecTime(null); };

    const editorOptions = {
        minimap: { enabled: false }, fontSize: 14.5, lineHeight: 23,
        fontFamily: "'JetBrains Mono', 'Inter', ui-monospace, monospace",
        scrollBeyondLastLine: false, automaticLayout: true, readOnly,
        wordWrap: 'on', padding: { top: 16, bottom: 16 },
        tabSize: 4, contextmenu: false,
        scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 },
        cursorBlinking: 'smooth', smoothScrolling: true,
        bracketPairColorization: { enabled: true },
    };

    const CONTAINER_STYLE = {
        display: 'flex', flexDirection: 'row', height: '650px', minHeight: '500px',
        border: `1px solid ${T.border}`, borderRadius: 18, overflow: 'hidden',
        background: T.chrome, boxShadow: '0 24px 60px rgba(0,0,0,0.18)',
        fontFamily: "var(--cd-font-body)",
    };

    // ─── WEB MODE ─────────────────────────────────────────────────────────────
    if (mode === 'web') {
        const TABS = [
            { key: 'html', label: 'index.html', icon: <Html5Outlined style={{ color: '#e34c26' }} />, accent: '#e34c26', lang: 'html', value: html, setter: setHtml },
            { key: 'css',  label: 'style.css',  icon: <BgColorsOutlined style={{ color: T.accent }} />,   accent: T.accent,   lang: 'css',  value: css,  setter: setCss },
            { key: 'js',   label: 'script.js',  icon: <JavaScriptOutlined style={{ color: T.accent }} />, accent: T.accent, lang: 'javascript', value: js, setter: setJs },
        ];
        const active = TABS.find(t => t.key === activeTab) || TABS[0];

        return (
            <div className="cp-root cp-split" style={CONTAINER_STYLE}>
                <style dangerouslySetInnerHTML={{ __html: CP_CSS }} />

                {/* Editor side */}
                <div className="cp-split-pane" style={{ width: '50%', display: 'flex', flexDirection: 'column', borderRight: `1px solid ${T.border}` }}>
                    <div style={{ background: T.chrome, padding: '0 16px', height: 46, display: 'flex', alignItems: 'center', borderBottom: `1px solid ${T.border}` }}>
                        <TrafficLights />
                        <CodeOutlined style={{ color: T.textMuted, marginRight: 8, fontSize: 14 }} />
                        <Text style={{ color: T.textMuted, fontSize: 11, fontWeight: 800, letterSpacing: '0.1em' }}>CD Playground</Text>
                    </div>
                    <div className="cp-file-tabs" style={{ background: T.chrome, padding: '10px 10px 0', display: 'flex' }}>
                        {TABS.map(t => (
                            <button key={t.key} type="button" aria-pressed={activeTab === t.key} className={`cp-tab${activeTab === t.key ? ' cp-tab-active' : ''}`}
                                style={{ '--accent': t.accent }} onClick={() => setActiveTab(t.key)}>
                                {t.icon}{t.label}
                            </button>
                        ))}
                    </div>
                    <div style={{ flex: 1, overflow: 'hidden', background: T.surface }}>
                        <Editor
                            theme={isDark ? 'vs-dark' : 'vs'}
                            key={active.key} height="100%" defaultLanguage={active.lang} value={active.value}
                            onChange={val => active.setter(val || '')} onMount={handleEditorDidMount}
                            options={editorOptions} loading={<Spin style={{ display: 'block', margin: '50px auto' }} />}
                        />
                    </div>
                </div>

                {/* Preview side */}
                <div className="cp-split-pane" style={{ width: '50%', display: 'flex', flexDirection: 'column', background: T.surface }}>
                    <div style={{ background: T.chrome, padding: '0 14px', height: 46, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: `1px solid ${T.border}` }}>
                        <div style={{ background: T.surface, padding: '5px 14px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 7, border: `1px solid ${T.border}` }}>
                            <span className="cp-live-dot" />
                            <GlobalOutlined style={{ color: T.textMuted, fontSize: 11 }} />
                            <Text style={{ color: T.textMuted, fontSize: 11, fontWeight: 700 }}>localhost:3000</Text>
                        </div>
                        <Tooltip title="Tải lại preview">
                            <button className="cp-icon-btn" type="button" aria-label="Tải lại preview" style={{ background: T.chrome, color: T.textMuted }} onClick={handleReloadPreview}>
                                <ReloadOutlined style={{ fontSize: 13 }} />
                            </button>
                        </Tooltip>
                    </div>
                    <div style={{ flex: 1, position: 'relative' }}>
                        <WebPreview key={refreshKey} html={srcDoc} />
                    </div>
                </div>
            </div>
        );
    }

    // ─── PYTHON MODE ──────────────────────────────────────────────────────────
    const statusMeta = {
        idle:    { label: 'Sẵn sàng', color: T.textMuted, icon: null },
        running: { label: 'Đang chạy...', color: T.accent, icon: <span className="cp-spinner" /> },
        success: { label: 'Thành công', color: T.success, icon: <CheckCircleFilled style={{ fontSize: 12 }} /> },
        error:   { label: 'Lỗi', color: T.error, icon: <CloseCircleFilled style={{ fontSize: 12 }} /> },
    }[outputStatus];

    return (
        <div className="cp-root" style={{ ...CONTAINER_STYLE, flexDirection: 'column' }}>
            <style dangerouslySetInnerHTML={{ __html: CP_CSS }} />

            {/* Header */}
            <div style={{ background: T.chrome, padding: '11px 22px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${T.border}`, flexWrap: 'wrap', gap: 10 }}>
                <Space size={12} wrap>
                    <TrafficLights />
                    <div style={{ background: T.surface, padding: '5px 14px', borderRadius: 20, display: 'flex', alignItems: 'center', gap: 7 }}>
                        <FileTextOutlined style={{ color: T.accent, fontSize: 13 }} />
                        <Text style={{ color: T.text, fontWeight: 700, fontSize: 12.5 }}>main.py</Text>
                    </div>
                    <Tooltip title="Môi trường thực thi: Python 3.10.0">
                        <Tag style={{ background: T.surface, color: T.textMuted, border: 'none', borderRadius: 20, padding: '2px 10px', fontSize: 11 }}>
                            <MacCommandOutlined /> Python 3.10
                        </Tag>
                    </Tooltip>
                </Space>
                <button type="button" className={`cp-run-btn${isRunning ? ' running' : ''}`} onClick={runPython} disabled={readOnly || isRunning} style={{ padding: '9px 22px', fontSize: 13 }}>
                    {isRunning ? <span className="cp-spinner" /> : <PlayCircleOutlined style={{ fontSize: 15 }} />}
                    {isRunning ? 'ĐANG CHẠY...' : 'CHẠY CODE'}
                </button>
            </div>

            {/* Editor */}
            <div style={{ flex: 6, position: 'relative', borderBottom: `1px solid ${T.border}` }}>
                <Editor theme={isDark ? 'vs-dark' : 'vs'} height="100%" defaultLanguage="python" value={pythonCode}
                    onChange={val => setPythonCode(val || '')} onMount={handleEditorDidMount}
                    options={editorOptions} loading={<Spin style={{ display: 'block', margin: '50px auto' }} />} />
            </div>

            {/* Terminal */}
            <div style={{ flex: 4, background: T.surface, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                <div style={{ padding: '8px 12px', background: T.chrome, borderBottom: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <ConsoleSqlOutlined style={{ color: T.accent, fontSize: 13 }} />
                        <Text style={{ color: T.text, fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap' }}>Kết quả chạy</Text>
                        {outputStatus !== 'idle' && (
                            <span className="cp-fade" role="status" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 700, color: statusMeta.color }}>
                                {statusMeta.icon}{statusMeta.label}
                                {execTime !== null && outputStatus !== 'running' && <span style={{ color: T.textMuted, fontWeight: 500 }}>· {execTime}ms</span>}
                            </span>
                        )}
                    </div>
                    {pythonOutput && (
                        <Tooltip title="Xóa output">
                            <button className="cp-icon-btn" type="button" aria-label="Xóa output" onClick={handleClearTerminal}><ClearOutlined style={{ fontSize: 12 }} /></button>
                        </Tooltip>
                    )}
                </div>
                <div className="cp-terminal" style={{ flex: 1, padding: '16px 22px', overflowY: 'auto', fontFamily: "var(--cd-font-code)", fontSize: 13.5, lineHeight: 1.7, color: T.text }}>
                    {pythonOutput ? (
                        <pre className="cp-fade" style={{ margin: 0, whiteSpace: 'pre-wrap', color: outputStatus === 'error' ? '#f87171' : '#34d399' }}>
                            {pythonOutput}
                        </pre>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, opacity: 0.5 }}>
                            <Text style={{ color: T.textMuted, fontStyle: 'italic', fontSize: 13 }}>{'> Ready to execute...'}</Text>
                            <Text style={{ color: T.textMuted, fontStyle: 'italic', fontSize: 13 }}>{'> Bấm "CHẠY CODE" ở góc trên bên phải để xem kết quả.'}</Text>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default CodePlayground;
