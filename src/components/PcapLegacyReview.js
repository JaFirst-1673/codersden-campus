import React, { useEffect, useState } from 'react';
import { Button, Checkbox, Modal, message } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import { dateTime, pendingTests } from '../utils/pcapReport';

export default function PcapLegacyReview({ progress, studentId, name, num, admin, call }) {
  const [selection, setSelection] = useState([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [state, setState] = useState('checking');
  const pending = pendingTests(progress, num);
  const tests = progress.modules[num].minitests;
  const credited = Object.entries(tests).filter(([, t]) => t.recognition);
  const available = pending.filter((r) => !tests[r.slot]?.activeId);
  const chosen = available.filter((r) => selection.includes(r.slot));
  const hasCandidates = available.length > 0;
  useEffect(() => {
    if (!admin || !hasCandidates) return;
    let active = true;
    setState('checking');
    call('miniReconcile', { studentId, module: num })
      .then(({ count }) => {
        if (active) {
          setState('ready');
          if (count) message.success('Đã đối chiếu và công nhận ' + count + ' đề.');
        }
      })
      .catch(() => {
        if (active) setState('error');
      });
    return () => {
      active = false;
    };
  }, [admin, hasCandidates, studentId, num, call]);
  async function approve() {
    if (!chosen.length || saving) return;
    setSaving(true);
    try {
      const { count } = await call('miniRecognize', { studentId, module: num, slots: chosen.map((r) => r.slot) });
      message.success('Đã công nhận ' + count + ' đề cho ' + name + '.');
      setOpen(false);
      setSelection([]);
    } catch {
      message.error('Chưa lưu được. Hãy kiểm tra lại danh sách và quyền quản trị.');
    } finally {
      setSaving(false);
    }
  }
  const canChoose = admin && state !== 'checking';
  return (
    <>
      {!!credited.length && (
        <div className="pcap-credited">
          <CheckCircleOutlined />{' '}
          {credited
            .map(
              ([slot, t]) =>
                'Đề ' +
                slot +
                ' · ' +
                t.recognition.score +
                '% (' +
                (t.recognition.source === 'admin' ? 'Admin duyệt' : 'tự đối chiếu') +
                ')',
            )
            .join('  /  ')}
        </div>
      )}
      {!!pending.length && (
        <div className="pcap-legacy">
          <header>
            <strong>Chờ đối chiếu · {pending.length} đề</strong>
            {canChoose && hasCandidates && (
              <Checkbox
                checked={chosen.length === available.length}
                indeterminate={chosen.length > 0 && chosen.length < available.length}
                onChange={(e) => setSelection(e.target.checked ? available.map((r) => r.slot) : [])}
              >
                Chọn tất cả
              </Checkbox>
            )}
          </header>
          <p>
            {!admin
              ? 'Chỉ Admin có thể công nhận kết quả cũ.'
              : !hasCandidates
                ? 'Chờ học viên kết thúc lượt đang làm.'
                : state === 'checking'
                  ? 'Đang đối chiếu bài nộp gốc…'
                  : state === 'error'
                    ? 'Chưa thể tự đối chiếu. Kiểm tra lịch sử trước khi duyệt.'
                    : 'Chưa đủ dữ liệu để tự công nhận. Mỗi đề chỉ tính một lần, lấy điểm cao nhất.'}
          </p>
          <div>
            {pending.map((r) => (
              <label key={r.slot}>
                {admin && (
                  <input type="checkbox"
                    aria-label={'Chọn đề ' + r.slot}
                    disabled={!canChoose || !!tests[r.slot]?.activeId}
                    checked={chosen.includes(r)}
                    onChange={(e) =>
                      setSelection(
                        e.target.checked ? [...selection, r.slot] : selection.filter((n) => n !== r.slot),
                      )
                    }
                  />
                )}
                <span>Đề {r.slot}</span>
                <b>{r.score}%</b>
                <small>{tests[r.slot]?.activeId ? 'Đang làm bài' : dateTime(r.timestamp)}</small>
              </label>
            ))}
          </div>
          {admin && (
            <Button type="primary" disabled={!chosen.length || !canChoose} onClick={() => setOpen(true)}>
              Công nhận{chosen.length ? ' ' + chosen.length : ''} đề đã chọn
            </Button>
          )}
          <Modal
            title={'Công nhận kết quả học phần ' + num + '?'}
            open={open}
            okText="Xác nhận"
            cancelText="Quay lại"
            confirmLoading={saving}
            onCancel={() => !saving && setOpen(false)}
            onOk={approve}
            okButtonProps={{ disabled: !chosen.length }}
          >
            <strong>{name}</strong>
            <p>{chosen.map((r) => 'Đề ' + r.slot + ' · ' + r.score + '%').join(' / ')}</p>
            <p>
              Các đề này sẽ được tính khi xét mở học phần và xét chứng chỉ. Điểm và lịch sử làm bài được giữ
              nguyên. Campus sẽ lưu người duyệt và thời điểm duyệt.
            </p>
          </Modal>
        </div>
      )}
    </>
  );
}
