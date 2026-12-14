import React from 'react';
import { Select } from 'antd';
import { formatParts, combineFormats } from '../services/proctoring/examFormats';
const options = [ ['mc','Trắc nghiệm'], ['essay','Tự luận'], ['code','Lập trình'], ['file_upload','Nộp file ZIP'], ['file_link','Nộp link / file'], ['hkico','HKICO (riêng)'] ].map(([value,label]) => ({value,label}));
export default function ExamFormatPicker({value, onChange, disabled}) {
    return <Select disabled={disabled} mode="multiple" size="large" placeholder="Chọn các dạng bài" value={formatParts(value)} options={options} onChange={parts => {
        const added = parts.filter(p => !formatParts(value).includes(p));
        onChange(combineFormats(added.includes('hkico') ? ['hkico'] : parts.filter(p => p !== 'hkico')));
    }} />;
}
