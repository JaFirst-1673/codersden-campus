import React, { useState } from 'react';
import { Button, Form, Input, Select, Switch, Tabs } from 'antd';
import { CodeOutlined, DeleteOutlined, FileTextOutlined, PlusOutlined, SettingOutlined, ExperimentOutlined } from '@ant-design/icons';
import ReactMarkdown from 'react-markdown';
import QuestionImages from './QuestionImages';
import RichTextEditor from './RichTextEditor';
import CodeClassSuiteField, { validateCodeClassSuite } from './CodeClassSuiteField';
import { CODE_LANGUAGES, createCodeProblemSlug } from '../utils/codeProblem';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
import '../styles/codeClass.css';

const sectionToolbar = 'undo redo bold italic underline strikethrough bullist numlist fullscreen';

function StatementEditor({ value = '', onChange, id, label = 'Đề bài' }) {
    const [source, setSource] = useState(false);
    return <>
        <div className="codeclass-format-actions">
            <Button size="small" aria-expanded={source} onClick={() => setSource(!source)}>
                {source ? 'Ẩn mã HTML' : 'Sửa mã HTML'}
            </Button>
        </div>
        <div className={source ? 'codeclass-author-pair' : undefined}>
            <RichTextEditor id={id} ariaLabel={label} height={190} value={value} onChange={onChange}
                placeholder={label} />
            {source && <Input.TextArea aria-label="Mã nguồn HTML" className="codeclass-mono" rows={9}
                value={value} onChange={event => onChange(event.target.value)} />}
        </div>
    </>;
}

function ExtraStatement({ name, format }) {
    return <>
        <Form.Item name={[name, 'extraFormat']} label="Định dạng nội dung bổ sung" initialValue="text">
            <Select options={[{ value: 'text', label: 'Văn bản' }, { value: 'html', label: 'HTML' }, { value: 'markdown', label: 'Markdown' }]} />
        </Form.Item>
        <Form.Item name={[name, 'extraStatement']} label="Đề bài bổ sung">
            <Input.TextArea rows={3} maxLength={50000} />
        </Form.Item>
        {format === 'markdown' && <Form.Item noStyle shouldUpdate={(before, after) =>
            before.codeProblems?.[name]?.extraStatement !== after.codeProblems?.[name]?.extraStatement}>
            {form => {
                const value = form.getFieldValue(['codeProblems', name, 'extraStatement']);
                return value ? <div className="codeclass-markdown-preview">
                    <h4>Xem trước Markdown</h4><ReactMarkdown skipHtml>{value}</ReactMarkdown>
                </div> : null;
            }}
        </Form.Item>}
    </>;
}

function PrivateTests({ name }) {
    const form = Form.useFormInstance();
    return <details className="codeclass-private">
        <summary>Testcase riêng để chấm</summary>
        <p className="codeclass-test-audience">Chỉ giáo viên xem được bộ test này.</p>
        <Form.List name={[name, 'testCases']}>
            {(tests, { add, remove }) => <>
                {tests.map(field => <fieldset key={field.key} className="codeclass-test-editor">
                    <legend>Test riêng {field.name + 1}</legend>
                    {form.getFieldValue(['codeProblems', name, 'testCases', field.name, 'inputGzip']) ? <>
                        <Form.Item name={[field.name, 'inputGzip']} hidden><Input /></Form.Item>
                        <Form.Item name={[field.name, 'output']} hidden><Input /></Form.Item>
                        <p>Testcase nén dùng khi chấm tự động trên máy chủ.</p>
                    </> : <>
                        <Form.Item name={[field.name, 'input']} label="Input" rules={[{ type: 'string', max: 12000 }]}><Input.TextArea rows={2} maxLength={12000} /></Form.Item>
                        <Form.Item name={[field.name, 'output']} label="Output" rules={[{ type: 'string', max: 12000 }]}><Input.TextArea rows={2} maxLength={12000} /></Form.Item>
                    </>}
                    <Button danger type="text" onClick={() => remove(field.name)}>Bỏ test riêng</Button>
                </fieldset>)}
                <Button disabled={tests.length >= 30} icon={<PlusOutlined />} onClick={() => add({ input: '', output: '' })}>Thêm testcase riêng</Button>
            </>}
        </Form.List>
    </details>;
}

function CodeProblemFields({ name, variant }) {
    const form = Form.useFormInstance();
    const chosen = Form.useWatch('paperLanguage', form);
    const path = field => ['codeProblems', name, field];
    const ensureSlug = () => {
        const title = form.getFieldValue(path('title'));
        if (title?.trim() && !form.getFieldValue(path('slug'))) form.setFieldValue(path('slug'), createCodeProblemSlug(title));
    };
    const validateRequiredSection = label => (_, value) => {
        if (variant || !form.getFieldValue(path('structuredStatement'))) return Promise.resolve();
        const content = new DOMParser().parseFromString(sanitizeRichHtml(value), 'text/html').body;
        return content.textContent.trim() || content.querySelector('img')
            ? Promise.resolve() : Promise.reject(new Error(`Nhập ${label.toLowerCase()}.`));
    };
    const sectionField = (key, label, required = false) =>
        <Form.Item name={[name, 'statementSections', key]} label={label}
            rules={required ? [{ validator: validateRequiredSection(label) }] : []}>
            <RichTextEditor ariaLabel={label} height={90} toolbar={sectionToolbar} />
        </Form.Item>;
    const content = <>
        <Form.Item name={[name, 'contestProblem']} hidden valuePropName="checked"><Switch /></Form.Item>
        <Form.Item name={[name, 'structuredStatement']} hidden valuePropName="checked"><Switch /></Form.Item>
        <Form.Item name={[name, 'originalStatement']} hidden><Input.TextArea /></Form.Item>
        <Form.Item name={[name, 'outputChecker']} hidden><Input /></Form.Item>
        <Form.Item name={[name, 'slug']} hidden><Input /></Form.Item>
        <section className="codeclass-author-section">
            <Form.Item name={[name, 'title']} label="Tên bài" rules={[{ validator: (_, value) => variant || !form.getFieldValue(path('contestProblem')) || value?.trim()
                ? Promise.resolve() : Promise.reject(new Error('Nhập tên bài.')) }]}>
                <Input maxLength={150} placeholder="Ví dụ: Tổng hai số nguyên" onBlur={ensureSlug} />
            </Form.Item>
            <Form.Item name={[name, 'description']} label="Đề bài" required={!variant} rules={variant ? [] : [{ validator: (_, value) => {
                const parsed = new DOMParser().parseFromString(sanitizeRichHtml(value), 'text/html').body;
                return parsed.textContent.trim() || parsed.querySelector('img')
                    ? Promise.resolve() : Promise.reject(new Error('Nhập nội dung đề bài.'));
            } }]}>
                <StatementEditor />
            </Form.Item>
            <Form.Item name={[name, 'questionImages']} label="Ảnh đề bài"><QuestionImages /></Form.Item>
            {sectionField('requirements', 'Yêu cầu (nếu có)')}
            <div className="codeclass-author-pair">
                {sectionField('input', 'Yêu cầu đầu vào', true)}
                {sectionField('output', 'Yêu cầu đầu ra', true)}
            </div>
            <h4>Input và Output mẫu</h4>
            <Form.Item name={[name, 'codeClass']} rules={[{ validator: (rule, value) => !variant && form.getFieldValue(path('structuredStatement')) && !value
                ? Promise.reject(new Error('Thêm ít nhất một cặp Input và Output mẫu.')) : validateCodeClassSuite(rule, value) }]}>
                <CodeClassSuiteField onProblem={({ statementSections, ...problem }) => {
                    for (const [field, value] of Object.entries(problem)) {
                        if (value && !form.getFieldValue(path(field))) form.setFieldValue(path(field), value);
                    }
                    for (const [field, value] of Object.entries(statementSections || {})) {
                        const fieldPath = [...path('statementSections'), field];
                        if (!form.getFieldValue(fieldPath)) form.setFieldValue(fieldPath, value);
                    }
                    ensureSlug();
                }} />
            </Form.Item>
            {sectionField('constraints', 'Ràng buộc (nếu có)')}
        </section>
    </>;
    const settings =
        <section className="codeclass-author-section">
            <h4>Thông tin chung</h4>
            <details className="codeclass-author-extra">
                <summary>Nội dung bổ sung và giải pháp</summary>
                <Form.Item noStyle shouldUpdate={(before, after) => before.codeProblems?.[name]?.extraFormat !== after.codeProblems?.[name]?.extraFormat}>
                    {current => <ExtraStatement name={name} format={current.getFieldValue(path('extraFormat'))} />}
                </Form.Item>
                <Form.Item name={[name, 'explanation']} label="Giải pháp">
                    <RichTextEditor ariaLabel="Giải pháp" height={140} compact />
                </Form.Item>
            </details>
            <div className="codeclass-author-pair">
                <Form.Item name={[name, 'ioMode']} label="Input / Output" initialValue="stdio">
                    <Select options={[{ value: 'stdio', label: 'Đọc từ stdin, ghi ra stdout' }]} />
                </Form.Item>
                <Form.Item name={[name, 'floatTolerance']} label="Sai số tuyệt đối 0,000001 khi so sánh số thực" valuePropName="checked"><Switch /></Form.Item>
                <Form.Item name={[name, 'source']} label="Nguồn"><Input maxLength={250} /></Form.Item>
                <Form.Item name={[name, 'sourceDetails']} label="Chi tiết nguồn"><Input maxLength={500} /></Form.Item>
                <Form.Item name={[name, 'category']} label="Danh mục"><Input maxLength={150} placeholder="Ví dụ: Thuật toán tham lam" /></Form.Item>
                <Form.Item name={[name, 'difficulty']} label="Độ khó">
                    <Select allowClear options={['Dễ', 'Trung bình', 'Khó'].map(value => ({ value, label: value }))} />
                </Form.Item>
            </div>
            <Form.Item name={[name, 'tags']} label="Thẻ">
                <Select mode="tags" maxCount={12} tokenSeparators={[',']} placeholder="Nhập thẻ và nhấn Enter" />
            </Form.Item>
            <div className="codeclass-author-pair codeclass-author-flags">
                <Form.Item name={[name, 'published']} label="Sẵn sàng phát hành" valuePropName="checked" initialValue={true}><Switch /></Form.Item>
                <Form.Item name={[name, 'manualGrading']} label="Chấm thủ công" valuePropName="checked"><Switch /></Form.Item>
                <Form.Item name={[name, 'challengeEligible']} label="Cho phép dùng trong thử thách" valuePropName="checked"><Switch /></Form.Item>
            </div>
        </section>;
    const tests = <section className="codeclass-author-section">
        <PrivateTests name={name} />
    </section>;
    const starter = <section className="codeclass-author-section">
        {CODE_LANGUAGES.filter(option => !chosen || option.value === chosen).map(({ value, label }) => <Form.Item key={value} name={[name, 'starterCodes', value]} label={`Code khởi đầu · ${label}`}>
            <Input.TextArea className="codeclass-mono" rows={7} spellCheck={false} maxLength={50000} />
        </Form.Item>)}
    </section>;
    return <Tabs className="codeclass-author-tabs" size="small" items={[
        { key: 'content', label: 'Nội dung', icon: <FileTextOutlined aria-hidden="true" />, children: content },
        { key: 'tests', label: 'Testcase chấm điểm', icon: <ExperimentOutlined aria-hidden="true" />, children: tests },
        { key: 'starter', label: 'Code mẫu', children: starter },
        { key: 'settings', label: 'Thiết lập', icon: <SettingOutlined aria-hidden="true" />, children: settings },
    ].map(item => ({ ...item, forceRender: true }))} />;
}

export default function CodeClassAuthor({ exam = false, variant = false, offset = 0 }) {
    return <section className="codeclass-author codeclass-skin" aria-label="Soạn đề lập trình">
            <div className="codeclass-author-section">
                <Form.Item name="paperLanguage" label="Ngôn ngữ lập trình của đề"
                    rules={[{ required: true, message: 'Chọn một ngôn ngữ cho toàn bộ đề.' }]}
                    extra="Tất cả câu lập trình sẽ dùng ngôn ngữ này khi làm bài, chạy thử và chấm điểm.">
                    <Select style={{maxWidth: 360}} options={CODE_LANGUAGES} placeholder="Chọn Python 3 hoặc C++17" />
                </Form.Item>
            </div>
        <Form.List name="codeProblems">{(fields, { add, remove }) => <>
            <header className="codeclass-author-head">
                <span className="codeclass-mark"><CodeOutlined aria-hidden="true" /></span>
                <div><h2>Soạn đề lập trình</h2><p>{fields.length} bài</p></div>
                <Button type="primary" icon={<PlusOutlined />} onClick={() => add({ contestProblem: true, structuredStatement: true })}>Thêm bài</Button>
            </header>
            {fields.length === 0 && <p className="codeclass-author-empty">Thêm bài để nhập đề và bộ testcase.</p>}
            {fields.map(({ name, key }, index) => <article key={key} className="codeclass-author-problem exam-author-question-target"
                id={exam ? `exam-author-code-${index}` : undefined} tabIndex={exam ? -1 : undefined}>
                <header className="codeclass-problem-bar">
                    <Form.Item noStyle shouldUpdate={(before, after) => before.codeProblems?.[name]?.title !== after.codeProblems?.[name]?.title}>
                        {form => <h3><code>{String(offset + index + 1).padStart(2, '0')}</code>
                            <span>{form.getFieldValue(['codeProblems', name, 'title']) || (exam ? 'Câu lập trình' : 'Bài lập trình')}</span>
                        </h3>}
                    </Form.Item>
                    <Button danger type="text" aria-label={`Bỏ bài lập trình ${index + 1}`} icon={<DeleteOutlined />} onClick={() => remove(name)} />
                </header>
                <CodeProblemFields name={name} variant={variant} />
            </article>)}
        </>}</Form.List>
    </section>;
}
