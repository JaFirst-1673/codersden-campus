import React, { useEffect, useRef, useState } from 'react';
import { Alert, Button, Modal } from 'antd';
import { monitoringApi } from '../services/proctoring/monitoringApi';
import { PersonLabel } from './common/PersonAvatar';
export default function ExamOperations({ exam, students, selectedStudentId, selectedIds = [], onClose, onDone }) {
    const [kind, setKind] = useState('extend');
    const [target, setTarget] = useState(selectedIds.length ? 'selected' : selectedStudentId || 'all');
    const [minutes, setMinutes] = useState(5);
    const [text, setText] = useState('');
    const variants = exam.paperMode === 'multiple' ? exam.paperVariants : [];
    const [paperCode, setPaperCode] = useState(variants.find(paper => paper.code === exam.paperAssignments?.[selectedStudentId])?.code || variants[0]?.code);
    const questionPaper = variants.find(paper => paper.code === paperCode) || exam;
    const [question, setQuestion] = useState(questionPaper.mcQuestions?.length ? 'MC_0' : questionPaper.essayQuestions?.length ? 'Essay_0' : 'Code_0');
    const [excluded, setExcluded] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [receipt, setReceipt] = useState(null);
    const pending = useRef(null);
    const [previewKey, setPreviewKey] = useState(null);
    const multiAllowed = ['announce','reshare','extend'].includes(kind);
    const recipients = students.filter(s => selectedIds.includes(s.studentId));
    const [noticeData, setNoticeData] = useState(null);
    const notices = (noticeData && (paperCode ? noticeData.paperQuestionNotices?.[paperCode] : noticeData.questionNotices)) || null;
    useEffect(() => {
        let disposed = false;
        monitoringApi(exam.key, 'operationsState').then(data => { if (!disposed) setNoticeData(data); })
            .catch(() => { if (!disposed) setError('Không tải được trạng thái câu hỏi. Đóng và mở lại bảng để thử lại.'); });
        return () => { disposed = true; };
    }, [exam.key]);
    useEffect(() => {
        if (kind !== 'question') return;
        setExcluded(notices?.[question]?.excluded || false);
        setText(notices?.[question]?.text || '');
    }, [kind, question, notices]);
    const questions = [['MC', 'mcQuestions', 'Trắc nghiệm'], ['Essay', 'essayQuestions', 'Tự luận'], ['Code', 'codeProblems', 'Lập trình']].flatMap(([type, field, label]) => (questionPaper[field] || []).map((_, i) => ({ value: `${type}_${i}`, label: `${label} câu ${i + 1}` })));
    const send = async e => {
        e.preventDefault(); if (busy) return;
        const [questionType, index] = question.split('_');
        const payload = { kind, target: ['question','countdown'].includes(kind) ? 'all' : target, ...(target === 'selected' && multiAllowed ? { targets: selectedIds } : {}), minutes: Number(minutes), text, questionType, questionIndex: Number(index), excluded, ...(kind === 'question' && paperCode ? { paperCode } : {}) };
        const serialized = JSON.stringify(payload);
        if (target === 'selected' && multiAllowed && (!selectedIds.length || recipients.length !== selectedIds.length)) { setError('Danh sách chọn không còn đầy đủ. Đóng và chọn lại học sinh.'); return; }
        if (target === 'selected' && multiAllowed && previewKey !== serialized) { setPreviewKey(serialized); setError(''); return; }
        if (pending.current?.serialized !== serialized) pending.current = { serialized, operationId: crypto.randomUUID() };
        setBusy(true); setError(''); setReceipt(null);
        try {
            const result = await monitoringApi(exam.key, 'operate', { ...payload, operationId: pending.current.operationId });
            setReceipt(result);
            if (kind === 'question') {
                setNoticeData(previous => paperCode ? {
                    ...previous, paperQuestionNotices: { ...previous.paperQuestionNotices,
                        [paperCode]: { ...previous.paperQuestionNotices?.[paperCode], [question]: { text, excluded } } },
                } : { ...previous, questionNotices: { ...previous.questionNotices, [question]: { text, excluded } } });
            }
            onDone?.();
            // Keep the ID until input changes: repeated clicks/retries cannot grant time twice.
        } catch (err) { setError(err.message || 'Chưa thực hiện được. Có thể thử lại an toàn.'); }
        finally { setBusy(false); }
    };
    return <Modal open className="proctor-dialog em-panel-dialog" title="Điều hành trong giờ thi" onCancel={onClose} footer={null} width={650} zIndex={5200}>
        <form onSubmit={send} className="em-operations">
            <label>Thao tác<select value={kind} onChange={e => { setKind(e.target.value); setReceipt(null); setPreviewKey(null); if (target === 'selected' && !['announce','reshare','extend'].includes(e.target.value)) setTarget('all'); }}>
                <option value="countdown">Nhắc cả lớp có đếm ngược</option><option value="reshare">Yêu cầu chia sẻ lại màn hình</option><option value="incident">Ghi sự cố và bù giờ</option><option value="revoke">Kết thúc quyền rời trang</option><option value="extend">Cộng thời gian</option><option value="announce">Thông báo</option><option value="leave">Cho phép rời trang</option><option value="question">Đính chính / bỏ tính điểm câu hỏi</option><option value="submit">Yêu cầu nộp bài</option>
            </select></label>
            {!['question','countdown'].includes(kind) && <label>Áp dụng cho<select value={target} onChange={e => { setTarget(e.target.value); setPreviewKey(null); }}><option value="all">Cả lớp</option>{multiAllowed && selectedIds.length > 0 && <option value="selected">Nhóm đã chọn ({selectedIds.length})</option>}{students.map(s => <option key={s.studentId} value={s.studentId}>{s.displayName}</option>)}</select></label>}
            {['extend', 'leave', 'incident', 'countdown'].includes(kind) && <label>Số phút<input type="number" min="1" max="120" required value={minutes} onChange={e => { setMinutes(e.target.value); setPreviewKey(null); }} />{kind === 'extend' && <span>{[1,5,10].map(n => <button type="button" key={n} onClick={() => { setMinutes(n); setPreviewKey(null); }}>+{n} phút</button>)}</span>}</label>}
            {kind === 'question' && <>{variants.length > 0 && <label>Mã đề<select value={paperCode} onChange={e => {
                const paper = variants.find(item => item.code === e.target.value);
                setPaperCode(paper.code);
                setQuestion(paper.mcQuestions?.length ? 'MC_0' : paper.essayQuestions?.length ? 'Essay_0' : 'Code_0');
            }}>{variants.map(paper => <option key={paper.code}>{paper.code}</option>)}</select></label>}<label>Câu hỏi<select value={question} onChange={e => setQuestion(e.target.value)}>{questions.map(q => <option key={q.value} value={q.value}>{q.label}</option>)}</select></label><label><input type="checkbox" checked={excluded} onChange={e => setExcluded(e.target.checked)} /> Không tính điểm câu này</label><p>{paperCode ? `Áp dụng cho học viên mang mã ${paperCode}` : 'Áp dụng cả lớp'}, giữ nguyên đề và đáp án đã nhập. Trắc nghiệm thường chia điểm phần đó cho các câu còn lại; HKICO bỏ cộng/trừ câu này. Tự luận/lập trình bỏ điểm câu đó. Bỏ chọn để khôi phục tính điểm. Bài đã chấm được đánh dấu cần chấm/lưu lại, không tự sửa điểm đã công bố.</p></>}
            <label>{kind === 'announce' ? 'Nội dung thông báo' : 'Nội dung / lý do'}<textarea required maxLength={2000} rows={3} value={text} onChange={e => { setText(e.target.value); setPreviewKey(null); }} /></label>
            <p>{kind === 'countdown' ? 'Gửi mốc nhắc chung cho cả lớp, đếm từ lúc máy chủ lưu. Đây không phải hạn nộp: không cộng/trừ giờ và không tự nộp. Thông báo mới thay thế thanh đếm ngược cũ.' : kind === 'reshare' ? 'Học sinh tự bấm Chia sẻ lại và cấp quyền chọn toàn bộ màn hình. Không tải lại hay nộp bài; xác nhận đã đọc không có nghĩa là đã chia sẻ lại.' : kind === 'revoke' ? 'Kết thúc ngay quyền rời trang còn hiệu lực; học sinh nhận yêu cầu quay lại. Không dừng chia sẻ hoặc đồng hồ.' : kind === 'incident' ? 'Lưu sự cố và cộng phút bù trong cùng một thao tác; chỉ áp dụng cho bài đang làm.' : kind === 'submit' ? 'Gửi yêu cầu, không tự nộp thay học sinh. Theo dõi trạng thái bài bên dưới.' : kind === 'leave' ? 'Thời hạn bắt đầu ngay khi lệnh được lưu. Vẫn ghi nhận sự kiện nhưng đánh dấu được phép; không dừng đồng hồ.' : kind === 'extend' ? 'Chỉ cộng cho bài đang làm; không mở lại bài đã nộp.' : 'Học sinh thấy nội dung và bấm xác nhận đã đọc.'}</p>
            <p>Thao tác cần trang làm bài phiên bản mới. Tab chia sẻ riêng chỉ hiện thông báo, không điều khiển đồng hồ của tab bài cũ.</p>
            {target === 'selected' && multiAllowed && <section className="em-assistance-item"><strong>Danh sách nhận ({recipients.length})</strong>{recipients.map(s => <p key={s.studentId}>{s.displayName} · {s.status === 'in_progress' ? 'Đang làm' : ['completed','graded'].includes(s.status) ? 'Đã nộp' : 'Chưa bắt đầu'}{kind !== 'announce' && s.status !== 'in_progress' ? ' — sẽ bỏ qua' : ''}</p>)}{previewKey && <p role="status">Kiểm tra danh sách, nội dung và số phút ở trên rồi xác nhận. Máy chủ sẽ kiểm tra lại trạng thái bài khi thực hiện.</p>}</section>}
            {error && <Alert type="error" message={error} />}
            {receipt && <Alert type="success" message={`Đã áp dụng cho ${receipt.applied.length} học sinh; bỏ qua ${receipt.skipped.length} trường hợp không đủ điều kiện.`} />}
            {receipt && <Button onClick={() => { pending.current = null; setReceipt(null); setPreviewKey(null); }}>Thao tác mới (cho phép thực hiện lại)</Button>}
            <Button htmlType="submit" type="primary" loading={busy} disabled={kind === 'question' && (!questions.length || !noticeData)}>{target === 'selected' && multiAllowed ? previewKey ? 'Xác nhận thực hiện cho nhóm' : 'Xem trước thao tác nhóm' : 'Thực hiện'}</Button>
        </form>
        <h4>Trạng thái nộp bài</h4>{students.map(s => <p key={s.studentId}><PersonLabel name={s.displayName} photoURL={s.photoURL} size={22}>
            {`${s.displayName}: ${['completed','graded'].includes(s.status) ? 'Đã nộp' : s.status === 'in_progress' ? 'Chưa nộp — đang làm' : 'Chưa bắt đầu'}`}
        </PersonLabel></p>)}
    </Modal>;
}
