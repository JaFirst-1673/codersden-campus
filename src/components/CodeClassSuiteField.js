import React, { useState } from 'react';
import { Alert, Button, Input, InputNumber } from 'antd';
import { FileAddOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { codeClassSuite, importCodeClassSuite, MAX_CASE_CHARS, MAX_SAMPLE_EXPLANATION_CHARS } from '../services/codeClass/judge';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import '../styles/codeClass.css';

export const validateCodeClassSuite = (_, value) => {
    if (!value) return Promise.resolve();
    try { codeClassSuite(value); return Promise.resolve(); }
    catch (error) { return Promise.reject(error); }
};

export default function CodeClassSuiteField({ value, onChange, id, onProblem }) {
    const [error, setError] = useState('');
    const [selectedTest, setSelectedTest] = useState(0);
    const tests = value?.tests || [];
    const active = Math.min(selectedTest, tests.length - 1);
    const updateTest = (field, nextValue) => onChange?.({
        ...value, tests: tests.map((item, index) => index === active ? { ...item, [field]: nextValue } : item),
    });
    async function importFile(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setError('');
        try {
            if (file.size > 700000) throw new Error('Tệp testcase quá lớn.');
            const { title, description, ...suite } = importCodeClassSuite(await file.text());
            onChange?.(suite);
            setSelectedTest(0);
            onProblem?.({ title, description: sanitizeRichHtml(description) });
        } catch (failure) { setError(failure instanceof SyntaxError ? 'Tệp JSON chưa đúng định dạng.' : failure.message); }
    }
    return <div id={id} className="codeclass-suite">
        <div className="codeclass-actions">
            <label className="codeclass-import"><UploadOutlined aria-hidden="true" /> Nhập JSON CodeClass
                <input type="file" aria-label="Nhập JSON CodeClass" accept=".json,application/json" onChange={importFile} />
            </label>
            {!value && <>
                <Button icon={<PlusOutlined />} onClick={() => {
                    setSelectedTest(0);
                    onChange?.({ time: 2, tests: [{ input: '', output: '' }] });
                }}>Thêm cặp mẫu</Button>
                <Button type="text" icon={<FileAddOutlined />} onClick={() => {
                    setError('');
                    setSelectedTest(0);
                    onChange?.({ time: 2, tests: [{ input: '2 3\n', output: '5\n' }, { input: '-6 4\n', output: '-2\n' }] });
                    onProblem?.({ title: 'Tổng hai số nguyên', description: 'Cho hai số nguyên a và b. Tính tổng của chúng.',
                        statementSections: { input: 'Một dòng chứa hai số nguyên a và b, cách nhau bằng khoảng trắng.', output: 'In tổng a + b trên một dòng.' } });
                }}>Dùng đề mẫu</Button>
            </>}
        </div>
        {error && <Alert type="error" showIcon message={error} />}
        {!value && <p className="codeclass-suite-empty">Thêm ít nhất một testcase để học viên chạy và kiểm tra kết quả trên web.</p>}
        {value && <>
            <div className="codeclass-suite-meta">
                <span>{tests.length} testcase công khai</span>
                <label>Giới hạn mỗi test <InputNumber aria-label="Thời gian mỗi test (giây)" value={value.time} min={0.1} max={10} step={0.1}
                    onChange={time => onChange?.({ ...value, time: time ?? 2 })} /> <span>giây</span></label>
            </div>
            <div className="codeclass-test-picker" role="group" aria-label="Chọn testcase">
                {tests.map((_, index) => <button key={index} type="button" aria-pressed={index === active} onClick={() => setSelectedTest(index)}>
                    Mẫu {index + 1}
                </button>)}
                <Button icon={<PlusOutlined />} size="small" disabled={tests.length >= 30} onClick={() => {
                    setSelectedTest(tests.length);
                    onChange?.({ ...value, tests: [...tests, { input: '', output: '' }] });
                }}>Thêm cặp mẫu</Button>
            </div>
            {active >= 0 && <fieldset className="codeclass-test-editor" aria-label={`Test mẫu ${active + 1}`}>
                {['input', 'output'].map(field => <label key={field}>{field === 'input' ? 'Input mẫu' : 'Output mẫu'} {active + 1}
                    <Input.TextArea aria-label={`${field === 'input' ? 'Input mẫu' : 'Output mẫu'} ${active + 1}`}
                        maxLength={MAX_CASE_CHARS} rows={4} value={tests[active][field]}
                        placeholder={field === 'input' ? 'stdin' : 'stdout'}
                        onChange={event => updateTest(field, event.target.value)} />
                </label>)}
                <label className="codeclass-example-explanation-field">
                    Giải thích mẫu {active + 1} (nếu có)
                    <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} value={tests[active].explanation ?? ''}
                        maxLength={MAX_SAMPLE_EXPLANATION_CHARS} onChange={event => updateTest('explanation', event.target.value)} />
                </label>
                <Button danger type="text" onClick={() => {
                    setSelectedTest(Math.max(0, active - 1));
                    onChange?.(tests.length === 1 ? null : { ...value, tests: tests.filter((_, index) => index !== active) });
                }}>Bỏ cặp mẫu</Button>
            </fieldset>}
        </>}
    </div>;
}
