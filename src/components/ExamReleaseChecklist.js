import { useState } from 'react';
import { Alert, Button, InputNumber, Modal, Space, Table, Typography } from 'antd';
import ExamPreview from './ExamPreview';
import { PersonLabel } from './common/PersonAvatar';

export const questionSections = [
    ['mcQuestions', 'Trắc nghiệm'], ['essayQuestions', 'Tự luận'], ['codeProblems', 'Lập trình'],
];

export default function ExamReleaseChecklist({ examination, papers, counts, onCounts, students, assignments,
    distribute, manual, distribution, loading, onRelease, onClose }) {
    const [preview, setPreview] = useState(null);
    const multiple = examination.paperMode === 'multiple';
    const assigned = students.filter(student => papers.some(paper => paper.code === assignments[student.id])).length;
    const uniqueConflict = distribution === 'unique' && new Set(students.map(student => assignments[student.id]).filter(Boolean)).size < assigned;
    const mismatch = paper => questionSections.some(([field]) => counts[field] != null && counts[field] !== (paper[field]?.length || 0));
    const blocked = papers.some(paper => paper.error || mismatch(paper)) || !students.length || (multiple && (assigned !== students.length || uniqueConflict));

    return <>
        <Modal title="Duyệt đề trước khi phát hành" open={!preview} width={820} zIndex={1100}
            okText="Phát hành và thông báo cho lớp" cancelText="Quay lại soạn đề" onCancel={onClose}
            closable={!loading} maskClosable={false} confirmLoading={loading} onOk={onRelease}
            okButtonProps={{ disabled: blocked }}>
            <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                <div>
                    <Typography.Title level={5} style={{ marginBottom: 4 }}>{examination.title}</Typography.Title>
                    <Typography.Text type="secondary">{examination.className} · {examination.schedule}</Typography.Text>
                </div>
                <div>
                    <Typography.Text strong>Số câu yêu cầu trên mỗi đề</Typography.Text>
                    <div><Typography.Text type="secondary">Ví dụ 40 trắc nghiệm và 5 tự luận. Để trống phần không cần đối chiếu.</Typography.Text></div>
                    <Space wrap>
                        {questionSections.map(([field, label]) => <label key={field} style={{ display: 'grid', gap: 4, marginTop: 8 }}>
                            {label}<InputNumber min={0} max={200} precision={0} value={counts[field] ?? null}
                                onChange={value => onCounts({ ...counts, [field]: value })} />
                        </label>)}
                    </Space>
                </div>
                <Table size="small" rowKey="code" pagination={false} dataSource={papers} scroll={{ x: 580 }}
                    columns={[
                        { title: 'Đề', render: (_, paper) => paper.code },
                        ...questionSections.map(([field, label]) => ({ title: label, key: field, render: (_, paper) => {
                            const actual = paper[field]?.length || 0;
                            return <Typography.Text type={counts[field] != null && counts[field] !== actual ? 'danger' : undefined}>
                                {actual}{counts[field] != null && ` / ${counts[field]}`}</Typography.Text>;
                        } })),
                        ...(multiple ? [{ title: 'Học viên', render: (_, paper) => students.filter(student => assignments[student.id] === paper.code).length }] : []),
                        { title: 'Kiểm tra', render: (_, paper) => <Space direction="vertical" size={0}>
                            {paper.error && <Typography.Text type="danger">{paper.error}</Typography.Text>}
                            <Button type="link" onClick={() => setPreview(paper)}>
                                Xem như học viên
                            </Button>
                        </Space> },
                    ]} />
                {multiple && <Alert type={assigned === students.length && assigned && !uniqueConflict ? 'success' : 'warning'} showIcon
                    message={uniqueConflict ? 'Một số học viên đang trùng mã đề.' : `Đã phân đề cho ${assigned}/${students.length} học viên`}
                    description={manual && assigned < students.length ? 'Quay lại mục Mã đề & phân đề để gán các bạn còn thiếu.' : undefined}
                    action={!manual && (assigned < students.length || uniqueConflict) && <Button size="small" onClick={distribute}>Phân đề</Button>} />}
                {multiple && assigned > 0 && <details>
                    <summary>Xem học viên theo mã đề</summary>
                    <ul>{papers.map(paper => {
                        const members = students.filter(student => assignments[student.id] === paper.code);
                        return <li key={paper.code}><strong>{paper.code}</strong>{' · '}
                            {members.length ? <Space size={8} wrap>{members.map(student =>
                                <PersonLabel key={student.id} name={student.name} photoURL={student.photoURL} size={22} />)}</Space> : 'Chưa có học viên'}</li>;
                    })}</ul>
                </details>}
                {!students.length && <Alert type="warning" showIcon message="Lớp chưa có học viên đủ điều kiện tại thời điểm mở đề." />}
            </Space>
        </Modal>
        {preview && <ExamPreview exam={{ ...examination, ...preview, paperMode: 'single', paperCode: multiple ? preview.code : null }}
            learnerView onClose={() => setPreview(null)} />}
    </>;
}
