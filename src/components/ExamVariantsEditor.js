import React, { useState } from 'react';
import { Alert, Button, Card, Input, Modal, Select, Space, Table, Tag, Upload } from 'antd';
import { DownloadOutlined, EditOutlined, EyeOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import ExamPreview from './ExamPreview';
import { PersonLabel } from './common/PersonAvatar';
import ImportWordExam from './ImportWordExam';
import { downloadWordPaperTemplate } from '../services/import/examWordTemplate';
import { formatParts } from '../services/proctoring/examFormats';
import { distributePapers, downloadPaperTemplate, hasVariantContent, mergeWordVariants, readVariantWorkbook } from '../utils/examVariants';

export default function ExamVariantsEditor({
  format, title, students, papers, setPapers, distribution, setDistribution,
  assignments, setAssignments, locked, busy, setBusy, messageApi, renderPaperEditor,
}) {
  const [active, setActive] = useState(0);
  const [preview, setPreview] = useState(null);
  const [draft, setDraft] = useState(null);
  const [replaceFile, setReplaceFile] = useState(null);
  const activeIndex = Math.min(active, papers.length - 1);
  const paper = papers[activeIndex];
  const codes = papers.map(item => item.code);
  const counts = Object.values(assignments).reduce((totals, code) => totals.set(code, (totals.get(code) || 0) + 1), new Map());

  function addPaper() {
    const next = Array.from({ length: 100 }, (_, index) => `M${String(index + 1).padStart(2, '0')}`).find(code => !codes.includes(code));
    setActive(papers.length);
    setPapers([...papers, { code: next }]);
    if (distribution !== 'manual') setAssignments({});
  }

  function renamePaper(code) {
    const next = code.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    setPapers(papers.map(item => item === paper ? { ...item, code: next } : item));
    setAssignments({});
  }

  function previewDistribution() {
    try {
      if (codes.includes('') || new Set(codes).size !== codes.length) throw new Error('Mỗi mã đề cần một tên riêng.');
      setAssignments(distributePapers(students.map(student => student.id), codes, distribution));
    } catch (error) {
      messageApi.error(error.message);
    }
  }

  async function importPaper(file) {
    const index = activeIndex;
    setBusy(true);
    try {
      const uploaded = await readVariantWorkbook(file, format, paper.code);
      setPapers(current => current.map((item, i) => i === index ? { ...uploaded, code: item.code, promptPdf: item.promptPdf || null } : item));
      messageApi.success(`Đã nhập mã ${paper.code || index + 1}.`);
    } catch (error) {
      messageApi.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  function validateWord(parsed) {
    if (locked) throw new Error('Bài thi đã mở. Mã đề đã được chốt.');
    const parts = formatParts(format);
    for (const paper of parsed) {
      const unsupported = paper.questions.find(question => !parts.includes(question.type) && !(question.type === 'mc' && parts.includes('hkico')));
      if (unsupported) throw new Error(`Mã ${paper.code} có câu ${unsupported.number} ngoài định dạng đang bật. Kiểm tra mục Thiết lập bài thi.`);
      if (paper.questions.length > 200) throw new Error(`Mã ${paper.code} vượt quá 200 câu.`);
    }
    const incomingCodes = new Set(parsed.map(paper => paper.code));
    const retained = papers.filter(item => incomingCodes.has(item.code) || hasVariantContent(item)).length;
    const newCodes = parsed.filter(item => !codes.includes(item.code)).length;
    if (retained + newCodes > 100) throw new Error('Mỗi bài thi dùng tối đa 100 mã đề.');
  }

  function applyWord(uploaded) {
    const next = mergeWordVariants(papers, uploaded);
    const nextCodes = new Set(next.map(item => item.code));
    if (codes.length !== nextCodes.size || codes.some(code => !nextCodes.has(code))) setAssignments({});
    setPapers(next);
    setActive(next.findIndex(item => item.code === uploaded[0].code));
  }

  function closeEditor() {
    setDraft(null);
    setBusy(false);
  }

  const assignmentColumns = [
    { title: 'Học viên', dataIndex: 'name', render: (name, row) => <PersonLabel name={name} photoURL={row.photoURL} /> },
    { title: 'Mã đề', width: 155, render: (_, student) => distribution === 'manual' && !locked
      ? <Select aria-label={`Mã đề của ${student.name}`} style={{ width: '100%' }}
          placeholder="Chọn mã đề" disabled={busy} value={assignments[student.id]}
          options={codes.filter(Boolean).map(code => ({ value: code, label: code }))}
          onChange={code => setAssignments(current => ({ ...current, [student.id]: code }))} />
      : assignments[student.id] || 'Chưa phân' },
  ];

  return <Space direction="vertical" size="large" style={{ width: '100%' }}>
    {locked && <Alert showIcon type="info" message="Mã đề và cách phân đã được chốt khi bài thi mở." />}
    <Card size="small" title="Nội dung từng mã đề" extra={<Space wrap>
      <Button icon={<DownloadOutlined />} onClick={() => downloadPaperTemplate(format)}>Mẫu Excel</Button>
      <Button icon={<DownloadOutlined />} onClick={() => {
        downloadWordPaperTemplate(format, paper?.code).catch(error => messageApi.error(error.message));
      }}>Mẫu Word</Button>
    </Space>}>
      <Space wrap style={{ marginBottom: 16 }}>
        {papers.map((item, index) => <Button key={index} type={item === paper ? 'primary' : 'default'} disabled={busy}
          onClick={() => setActive(index)}>{item.code || `Mã ${index + 1}`}</Button>)}
        {!locked && <Button icon={<PlusOutlined />} disabled={busy || papers.length >= 100} onClick={addPaper}>Thêm mã</Button>}
      </Space>
      {(!locked || busy) && <div style={{ marginBottom: 14 }}>
        <Space wrap>
          <ImportWordExam variantImport={{ validate: validateWord, apply: applyWord }} disabled={busy || locked} onBusyChange={setBusy} />
          <span>Mỗi mã trong Word bắt đầu bằng một dòng riêng, ví dụ <strong>Mã đề: M01</strong>.</span>
        </Space>
      </div>}
      {paper && <Space direction="vertical" style={{ width: '100%' }}>
        <Space wrap>
          <Input aria-label="Tên mã đề" placeholder="Ví dụ M01" maxLength={12} value={paper.code}
            style={{ width: 145 }} disabled={locked || busy} onChange={event => renamePaper(event.target.value)} />
          {!locked && <>
            <Button icon={<EditOutlined />} disabled={busy} onClick={() => {
              setDraft({ index: activeIndex, paper });
              setBusy(true);
            }}>Soạn & thêm ảnh</Button>
            <Upload showUploadList={false} accept=".xlsx" disabled={busy} beforeUpload={file => {
              if (hasVariantContent(paper)) setReplaceFile(file);
              else void importPaper(file);
              return Upload.LIST_IGNORE;
            }}><Button icon={<UploadOutlined />} disabled={busy}>Nhập Excel</Button></Upload>
          </>}
          <Button icon={<EyeOutlined />} disabled={!hasVariantContent(paper) || busy} onClick={() => {
            setPreview({ paperMode: 'multiple', paperVariants: [paper], title, examFormat: format });
          }}>Xem trước</Button>
          {!locked && papers.length > 2 && <Button danger type="text" disabled={busy} onClick={() => {
            setPapers(papers.filter(item => item !== paper));
            setAssignments({});
          }}>Xóa mã</Button>}
        </Space>
        {hasVariantContent(paper) ? <Space wrap>
          {paper.fileName && <Tag color="blue">{paper.fileName}</Tag>}
          <span>{paper.mcQuestions?.length || 0} trắc nghiệm · {paper.essayQuestions?.length || 0} tự luận · {paper.codeProblems?.length || 0} lập trình
            {paper.content && ' · Có hướng dẫn'}{paper.promptPdf?.pages?.length ? ' · Có PDF' : ''}</span>
        </Space> : <span>Soạn trực tiếp, thêm ảnh hoặc nhập nội dung từ Word hay Excel.</span>}
      </Space>}
    </Card>

    <Card size="small" title={`Phân đề cho ${students.length} học viên`}>
      <Space wrap style={{ marginBottom: 12 }}>
        <Select aria-label="Cách phân đề" value={distribution} disabled={locked || busy} style={{ width: 255 }}
          options={[
            { value: 'balanced', label: 'Ngẫu nhiên, chia đều' },
            { value: 'unique', label: 'Mỗi học viên một mã riêng' },
            { value: 'manual', label: 'Chọn mã cho từng học viên' },
          ]}
          onChange={value => { setDistribution(value); setAssignments({}); }} />
        {!locked && distribution !== 'manual' && <Button disabled={busy} onClick={previewDistribution}>
          {Object.keys(assignments).length ? 'Chia lại' : 'Xem trước phân đề'}
        </Button>}
      </Space>
      <div style={{ marginBottom: 12 }}>
        {codes.filter(Boolean).map((code, index) => <Tag key={index}>{code} · {counts.get(code) || 0} học viên</Tag>)}
      </div>
      <Table size="small" rowKey="id" columns={assignmentColumns} dataSource={students}
        pagination={students.length > 8 ? { pageSize: 8, showSizeChanger: false } : false}
        locale={{ emptyText: 'Chọn lớp trong mục Thiết lập để xem danh sách học viên.' }} />
    </Card>
    <Modal open={Boolean(replaceFile)} title={`Nhập lại Excel cho mã ${paper?.code || ''}?`}
      okText="Nhập và thay nội dung" cancelText="Quay lại" onCancel={() => setReplaceFile(null)}
      onOk={() => { void importPaper(replaceFile); setReplaceFile(null); }}>
      Câu hỏi, ảnh trong câu hỏi và hướng dẫn hiện tại của mã này sẽ được thay bằng nội dung Excel. PDF đính kèm được giữ lại.
    </Modal>
    {draft && renderPaperEditor(draft.paper, closeEditor, updated => {
      setPapers(current => current.map((item, index) => index === draft.index ? updated : item));
      closeEditor();
    })}
    {preview && <ExamPreview exam={preview} onClose={() => setPreview(null)} />}
  </Space>;
}
