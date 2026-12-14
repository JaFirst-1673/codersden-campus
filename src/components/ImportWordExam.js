import React, { useRef, useState } from 'react';
import { Alert, Button, Modal, Radio, message } from 'antd';
import { deleteObject, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '../firebaseConfig';
import { convertImportedQuestions, importedImageIds, readDocxExam } from '../services/import/docxExam';
import { combineFormats, formatParts } from '../services/proctoring/examFormats';
import { finalizePaperUpload } from '../services/firebase/paperMedia';

const questionTypes = { mc: 'Trắc nghiệm', essay: 'Tự luận', code: 'Lập trình' };

export default function ImportWordExam({ form, onImported, variantImport, disabled, onBusyChange }) {
  const input = useRef();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null);
  const [mode, setMode] = useState('append');
  const [progress, setProgress] = useState('');
  const variants = Boolean(variantImport);

  function setWorking(value) {
    setBusy(value);
    onBusyChange?.(value || Boolean(draft));
  }

  function closeDraft() {
    setDraft(null);
    onBusyChange?.(false);
  }

  async function read(file) {
    if (!file) return;
    setWorking(true);
    setProgress('Đang đọc Word…');
    let opened = false;
    try {
      const parsed = await readDocxExam(file, { variants });
      if (variants) variantImport.validate(parsed.papers);
      setDraft({ ...parsed, name: file.name });
      opened = true;
    } catch (error) {
      message.error(error.message);
    } finally {
      setBusy(false);
      onBusyChange?.(opened);
    }
  }

  async function apply() {
    if (busy || !draft) return;
    setWorking(true);
    const uploaded = [];
    try {
      const sourcePapers = variants ? draft.papers : [draft];
      if (variants) variantImport.validate(sourcePapers);
      const ids = importedImageIds(sourcePapers);
      const urls = new Map();
      for (const id of ids) {
        const image = draft.images.get(id);
        setProgress(`Đang tải ảnh ${urls.size + 1}/${ids.size}…`);
        const bytes = Uint8Array.from(atob(image.data), char => char.charCodeAt(0));
        const target = ref(storage, `exam-question-images/${auth?.currentUser?.uid}/${crypto.randomUUID()}`);
        await uploadBytes(target, bytes, { contentType: image.type, cacheControl: 'private, no-store' });
        uploaded.push(target);
        urls.set(id, await finalizePaperUpload(target));
      }
      if (variants) {
        variantImport.apply(sourcePapers.map(paper => ({
          code: paper.code, fileName: draft.name, ...convertImportedQuestions(paper, urls),
        })));
      } else {
        const { content, ...data } = convertImportedQuestions(draft, urls);
        const old = form.getFieldsValue(true);
        if (mode === 'append') {
          for (const field of Object.keys(data)) data[field] = [...(old[field] || []), ...data[field]];
        }
        const parts = mode === 'append' ? formatParts(old.examFormat).filter(part => part !== 'hkico') : [];
        if (data.mcQuestions.length) parts.push('mc');
        if (data.essayQuestions.length) parts.push('essay');
        if (data.codeProblems.length) parts.push('code');
        if (content && !parts.some(part => part.startsWith('file_'))) parts.push('file_link');
        form.setFieldsValue({ ...data, examFormat: combineFormats(parts) });
        onImported(content, mode);
      }
      closeDraft();
      message.success(variants ? 'Đã nhập đề vào đúng mã trong Word.' : 'Đã điền câu hỏi từ Word.');
    } catch (error) {
      await Promise.allSettled(uploaded.map(target => deleteObject(target)));
      message.error('Chưa nhập được đề: ' + error.message);
    } finally {
      setBusy(false);
    }
  }

  function image(id, alt) {
    const media = draft.images.get(id);
    return media && <img key={id} alt={alt} src={`data:${media.type};base64,${media.data}`}
      style={{ display: 'block', maxWidth: '100%', maxHeight: 230 }} />;
  }

  return <>
    <input type="file" aria-label="Chọn file đề Word" accept=".docx" hidden ref={input}
      onChange={event => { void read(event.target.files[0]); event.target.value = ''; }} />
    <Button disabled={disabled} loading={busy && !draft} onClick={() => input.current.click()}>Nhập đề Word</Button>
    <Modal open={Boolean(draft)} title="Kiểm tra đề Word trước khi nhập" width={950}
      zIndex={5200} onCancel={() => !busy && closeDraft()} maskClosable={!busy} closable={!busy} keyboard={!busy}
      cancelText="Hủy" okText={variants ? 'Nhập theo mã đề' : 'Điền vào đề'} onOk={apply}
      confirmLoading={busy} cancelButtonProps={{ disabled: busy }}>
      {draft && <>
        <Alert showIcon type="info" message={variants
          ? 'Mỗi mã trong file sẽ được đưa vào đúng mã của bài thi.'
          : 'Đáp án và hướng dẫn chấm được lưu riêng với đề học viên.'}
          description={variants && 'Nếu mã đã tồn tại, các phần có trong Word sẽ thay phần tương ứng của mã đó. Các phần khác và PDF được giữ nguyên.'} />
        {!variants && <Radio.Group value={mode} onChange={event => setMode(event.target.value)} disabled={busy} style={{ margin: '16px 0' }}>
          <Radio value="append">Thêm vào câu hỏi hiện có</Radio>
          <Radio value="replace">Thay toàn bộ câu hỏi hiện có</Radio>
        </Radio.Group>}
        {busy && <p role="status">{progress}</p>}
        {draft.warnings.map((warning, i) => <Alert key={i} type="warning" message={warning} />)}
        <div style={{ maxHeight: '54vh', overflow: 'auto' }}>
          {(variants ? draft.papers : [{ ...draft, warnings: [] }]).map(paper => <section key={paper.code || 'shared'}>
            {paper.code && <h3>Mã đề {paper.code}</h3>}
            {paper.warnings.map((warning, i) => <Alert key={i} type="warning" message={warning} />)}
            {paper.questions.map((question, i) => <details key={i} style={{ padding: 10, borderBottom: '1px solid #ddd' }}>
              <summary>{questionTypes[question.type]} · Câu {question.number} · {question.body.slice(0, 100)}</summary>
              <p style={{ whiteSpace: 'pre-wrap' }}>{question.body}</p>
              {question.images.map(id => image(id, 'Ảnh câu hỏi'))}
              {Object.entries(question.options).map(([key, value]) => <div key={key}>
                <strong>{key}.</strong> {value}
                {(question.optionImages[key] || []).map(id => image(id, `Ảnh đáp án ${key}`))}
              </div>)}
              {question.correctAnswer && <p>Đáp án: {question.correctAnswer}</p>}
              {question.explanation && <p style={{ whiteSpace: 'pre-wrap' }}>{question.explanation}</p>}
            </details>)}
            {paper.instructions.length > 0 && <details>
              <summary>Hướng dẫn nộp bài</summary>
              {paper.instructions.map(({ text, images }, i) => <div key={i}>{text}{images.map(id => image(id, 'Ảnh hướng dẫn'))}</div>)}
            </details>}
          </section>)}
        </div>
      </>}
    </Modal>
  </>;
}
