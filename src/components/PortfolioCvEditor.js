import React, { useState } from 'react';
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Alert, Button, Checkbox, Form, Input, Modal, Select } from 'antd';

export const cvSectionLabels = { projects: 'Đồ án', results: 'Kết quả học tập', technologies: 'Công nghệ đã học' };

export function portfolioCv(cv, portfolio = {}) {
    const sections = Array.isArray(cv?.sections) ? cv.sections.filter(section => section?.id) : [];
    return {
        headline: cv?.headline ?? '',
        bio: cv?.bio ?? portfolio.bio ?? '',
        githubUrl: cv?.githubUrl ?? portfolio.githubUrl ?? '',
        linkedinUrl: cv?.linkedinUrl ?? portfolio.linkedinUrl ?? '',
        sections: [...sections, ...Object.keys(cvSectionLabels).filter(id => !sections.some(section => section.id === id)).map(id => ({ id }))],
    };
}

const sectionTemplates = ['Kỹ năng', 'Học vấn', 'Kinh nghiệm', 'Hoạt động', 'Giải thưởng và chứng chỉ', 'Mục tùy chỉnh'];

export default function PortfolioCvEditor({ initial, busy, onClose, onSave, onPublish, renderPreview }) {
    const [cv, setCv] = useState(initial);
    const [template, setTemplate] = useState('Kỹ năng');
    const [preview, setPreview] = useState(false);
    const [error, setError] = useState('');

    const change = (field, value) => setCv(previous => ({ ...previous, [field]: value }));
    const changeSection = (id, fields) => setCv(previous => ({
        ...previous,
        sections: previous.sections.map(section => section.id === id ? { ...section, ...fields } : section),
    }));

    function move(index, offset) {
        setCv(previous => {
            const sections = [...previous.sections];
            const target = index + offset;
            if (target < 0 || target >= sections.length) return previous;
            [sections[index], sections[target]] = [sections[target], sections[index]];
            return { ...previous, sections };
        });
    }

    function submit(publish) {
        setError('');
        if (cv.sections.some(section => !cvSectionLabels[section.id] && !section.hidden && (!section.title?.trim() || !section.body?.trim()))) {
            setError('Điền tiêu đề và nội dung cho các mục đang hiển thị trước khi lưu hoặc công khai.');
            setPreview(false);
            return;
        }
        for (const link of [cv.githubUrl, cv.linkedinUrl]) {
            if (!link.trim()) continue;
            try {
                if (['https:', 'http:'].includes(new URL(link.trim()).protocol)) continue;
            } catch {
                // The editor shows the same validation message for incomplete and unsupported links.
            }
            setError('Nhập liên kết GitHub và LinkedIn đầy đủ, bắt đầu bằng https:// hoặc http://.');
            setPreview(false);
            return;
        }
        const data = {
            headline: cv.headline.trim(), bio: cv.bio.trim(),
            githubUrl: cv.githubUrl.trim(), linkedinUrl: cv.linkedinUrl.trim(),
            sections: cv.sections.map(({ id, hidden, title, body }) => ({
                id, hidden: Boolean(hidden),
                ...(cvSectionLabels[id] ? {} : { title: title?.trim() || '', body: body?.trim() || '' }),
            })),
        };
        if (publish) onPublish(data);
        else onSave(data);
    }

    return <Modal open title={preview ? 'Xem trước CV' : 'Chỉnh sửa CV'} width={920} onCancel={onClose} closable={!busy}
        maskClosable={false} keyboard={!busy} className="pf-cv-modal"
        footer={<>
            <Button disabled={busy} onClick={() => setPreview(value => !value)}>{preview ? 'Quay lại chỉnh sửa' : 'Xem trước'}</Button>
            <Button disabled={busy} onClick={() => submit(false)}>Lưu bản nháp</Button>
            <Button type="primary" loading={busy} onClick={() => submit(true)}>Công khai CV</Button>
        </>}>
        {preview ? renderPreview(cv) : <Form layout="vertical" className="pf-cv-editor" disabled={busy}>
            <div className="pf-cv-intro-fields">
                <Form.Item label="Tiêu đề nghề nghiệp hoặc định hướng" htmlFor="cv-headline">
                    <Input id="cv-headline" value={cv.headline} maxLength={100} onChange={event => change('headline', event.target.value)}
                        placeholder="Ví dụ: Học viên phát triển web Python" />
                </Form.Item>
                <Form.Item label="Giới thiệu bản thân" htmlFor="cv-bio">
                    <Input.TextArea id="cv-bio" rows={4} maxLength={1200} showCount value={cv.bio} onChange={event => change('bio', event.target.value)}
                        placeholder="Bạn đang học gì, quan tâm đến lĩnh vực nào và muốn phát triển ra sao?" />
                </Form.Item>
                <div className="pf-cv-links">
                    <Form.Item label="Liên kết GitHub" htmlFor="cv-github">
                        <Input id="cv-github" maxLength={400} value={cv.githubUrl} onChange={event => change('githubUrl', event.target.value)} />
                    </Form.Item>
                    <Form.Item label="Liên kết LinkedIn" htmlFor="cv-linkedin">
                        <Input id="cv-linkedin" maxLength={400} value={cv.linkedinUrl} onChange={event => change('linkedinUrl', event.target.value)} />
                    </Form.Item>
                </div>
            </div>
            <div className="pf-cv-layout-fields">
                <h3>Các mục trong CV</h3>
                {cv.sections.map((section, index) => {
                    const campus = cvSectionLabels[section.id];
                    const label = campus || section.title || 'Mục mới';
                    return <fieldset key={section.id} className="pf-cv-editor-section">
                        <legend>{label}</legend>
                        <div className="pf-cv-editor-actions">
                            <Checkbox checked={!section.hidden} onChange={event => changeSection(section.id, { hidden: !event.target.checked })}
                                aria-label={`Hiển thị ${label}`}>Hiển thị</Checkbox>
                            <Button disabled={busy || index === 0} icon={<ArrowUpOutlined />} aria-label={`Đưa ${label} lên`} onClick={() => move(index, -1)} />
                            <Button disabled={busy || index === cv.sections.length - 1} icon={<ArrowDownOutlined />} aria-label={`Đưa ${label} xuống`} onClick={() => move(index, 1)} />
                            {!campus && <Button danger icon={<DeleteOutlined />} aria-label={`Xóa mục ${label}`} onClick={() =>
                                change('sections', cv.sections.filter(item => item.id !== section.id))} />}
                        </div>
                        {!campus && <>
                            <Input aria-label="Tiêu đề mục" maxLength={70} value={section.title} onChange={event => changeSection(section.id, { title: event.target.value })} placeholder="Tiêu đề mục" />
                            <Input.TextArea aria-label={`Nội dung ${label}`} maxLength={1800} rows={3} value={section.body}
                                onChange={event => changeSection(section.id, { body: event.target.value })} placeholder="Nêu vai trò, thời gian và kết quả của bạn" />
                        </>}
                    </fieldset>;
                })}
                <div className="pf-cv-editor-actions">
                    <Select aria-label="Loại mục mới" value={template} options={sectionTemplates.map(value => ({ value }))} onChange={setTemplate} />
                    <Button icon={<PlusOutlined />} disabled={busy || cv.sections.length >= 15} onClick={() => change('sections', [
                        ...cv.sections, { id: crypto.randomUUID(), title: template === 'Mục tùy chỉnh' ? '' : template, body: '' },
                    ])}>Thêm mục</Button>
                </div>
            </div>
        </Form>}
        {error && <Alert type="error" showIcon message={error} />}
    </Modal>;
}
