import React, { useState } from 'react';
import { Alert, Button, Input, Modal, Space, Typography } from 'antd';
import { callClaude } from '../utils/aiProvider';
import { essaySuggestionPrompt, examEssayText, parseEssaySuggestion } from '../utils/essayGradingAssist';

const formatted = value => value.toLocaleString('vi-VN', { maximumFractionDigits: 2 });

export default function ExamEssayAssistDialog({ question, answer, number, max, existing, onClose, onApply }) {
    const [response, setResponse] = useState(answer);
    const [imageContext, setImageContext] = useState('');
    const [suggestion, setSuggestion] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const prompt = examEssayText(question.prompt || question.questionText);
    const rubric = examEssayText(question.explanation || question.sampleAnswer);
    const hasImage = question.questionImages?.length > 0 || /<img\b/i.test(question.prompt || question.questionText || '');
    const isReplacement = Number.isFinite(existing?.score) || (typeof existing?.feedback === 'string' && Boolean(existing.feedback.trim()));

    const generate = async () => {
        if (loading || !response.trim() || !Number.isFinite(max)) return;
        setLoading(true);
        setError('');
        setSuggestion(null);
        try {
            const request = essaySuggestionPrompt({ question: prompt, rubric, answer: response.trim(), hasImage, imageContext: imageContext.trim(), max });
            if (request.length > 60000) throw new Error('Nội dung quá dài. Hãy rút gọn phần bài làm gửi cho AI.');
            setSuggestion(parseEssaySuggestion(await callClaude(request, 1000), max));
        } catch (failure) {
            setError(failure.message || 'Chưa tạo được gợi ý. Vui lòng thử lại.');
        } finally { setLoading(false); }
    };

    return <Modal open title={`AI gợi ý chấm · Câu ${number}`} onCancel={onClose} width={640} zIndex={1010}
        getContainer={() => document.fullscreenElement || document.body}
        closable={!loading} keyboard={!loading} maskClosable={false}
        footer={[
            <Button key="close" onClick={onClose} disabled={loading}>Đóng</Button>,
            <Button key="generate" type={suggestion ? 'default' : 'primary'} onClick={generate} loading={loading}
                disabled={!response.trim() || !prompt}>{suggestion || error ? 'Tạo lại gợi ý' : 'Gửi và tạo gợi ý'}</Button>,
            suggestion && <Button key="apply" type="primary" onClick={() => onApply(suggestion)}
                disabled={suggestion.score === null}>{isReplacement ? 'Thay điểm và nhận xét' : 'Điền điểm và nhận xét'}</Button>,
        ]}>
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Typography.Text>Thang điểm gợi ý <strong>{formatted(max)} điểm</strong>. Bạn có thể sửa điểm và nhận xét sau khi điền.</Typography.Text>
            <details>
                <summary>Đề bài và hướng dẫn chấm gửi cho AI</summary>
                <p className="essay-ai-feedback">{prompt || 'Câu này chưa có đề bài dạng chữ.'}</p>
                {rubric && <p className="essay-ai-feedback">{rubric}</p>}
            </details>
            <div>
                <label htmlFor="essay-ai-answer">Bài làm gửi cho AI</label>
                <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>Có thể xóa thông tin nhận dạng trước khi gửi.</Typography.Paragraph>
                <Input.TextArea id="essay-ai-answer" value={response} disabled={loading} autoSize={{ minRows: 3, maxRows: 8 }}
                    onChange={event => { setSuggestion(null); setResponse(event.target.value); }} />
            </div>
            {hasImage && <div>
                <label htmlFor="essay-ai-image">Mô tả ảnh để AI tham chiếu</label>
                <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>AI nhận phần chữ. Nếu ảnh ảnh hưởng đến điểm, hãy mô tả chi tiết cần đối chiếu.</Typography.Paragraph>
                <Input.TextArea id="essay-ai-image" value={imageContext} disabled={loading} maxLength={3000} rows={2}
                    onChange={event => { setSuggestion(null); setImageContext(event.target.value); }} />
            </div>}
            {error && <Alert type="error" showIcon message={error} />}
            {suggestion && <Alert type={suggestion.score === null ? 'warning' : 'info'} showIcon
                message={suggestion.score === null ? 'Cần giảng viên đối chiếu' : `Điểm đề xuất ${formatted(suggestion.score)} / ${formatted(max)}`}
                description={<div className="essay-ai-feedback">{suggestion.feedback}</div>} />}
        </Space>
    </Modal>;
}
