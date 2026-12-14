import React, { useRef, useState } from 'react';
import { Button, Modal, Alert, message, Space } from 'antd';
import { FileExcelOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { saveAs } from 'file-saver';
import './CapstoneGradeExcel.css';

export default function CapstoneGradeExcel({ project, rows, room }) {
  const input = useRef();
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState(null);
  const locked = project.status === 'completed' || !!project.publishedAt;
  async function action(kind, file) {
    setBusy(kind);
    try {
      const api = await import('./capstoneGradeSheet');
      if (kind === 'download') {
        const data = await api.makeSheet(project, rows, room);
        saveAs(
          new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
          ('Cham-do-an_' + room + '_HP' + project.hocPhan + '_' + project.title + '.xlsx').replace(
            /[\\/:*?"<>|]/g,
            '-',
          ),
        );
      } else if (kind === 'upload') {
        if (!/\.xlsx$/i.test(file.name) || file.size > 5242880) throw new Error('Chọn file .xlsx tối đa 5 MB.');
        const result = await api.readSheet(await file.arrayBuffer(), project, rows);
        setPreview({ ...result, project });
      } else {
        await runTransaction(db, (tx) =>
          api.applyGrades(
            tx,
            doc(db, 'capstone_projects', project.key),
            (key) => doc(db, 'capstone_submissions', key),
            preview.project,
            preview.changes,
          ),
        );
        message.success('Đã lưu ' + preview.changes.length + ' bài. Điểm chưa được công bố.');
        setPreview(null);
      }
    } catch (e) {
      message.error(e.code ? 'Không thể lưu điểm. Kiểm tra kết nối và quyền chấm điểm.' : e.message);
    } finally {
      setBusy('');
    }
  }
  const count = preview?.changes.length || 0;
  const invalid = !!preview?.errors.length;
  return (
    <div className="cp-grade-excel">
      <FileExcelOutlined aria-hidden="true" />
      <div>
        <strong>Chấm bằng Excel</strong>
        <div>
          {locked
            ? 'Đã khóa nhập điểm. Mẫu chỉ để đối chiếu.'
            : (project.type === 'GROUP'
                ? 'Mỗi nhóm một trang tính, giữ nguyên điểm cá nhân. '
                : 'Mỗi học viên một trang tính. ') +
              'Nhập điểm và nhận xét cho bài đã nộp. Ô trống giữ nguyên dữ liệu cũ.'}
        </div>
      </div>
      <Space wrap>
        <Button
          icon={<DownloadOutlined />}
          disabled={!!busy || !rows.length}
          loading={busy === 'download'}
          onClick={() => action('download')}
        >
          Tải mẫu chấm điểm
        </Button>
        {!locked && (
          <Button
            type="primary"
            icon={<UploadOutlined />}
            disabled={!!busy || !rows.some((r) => r.submission)}
            loading={busy === 'upload'}
            onClick={() => input.current.click()}
          >
            Nhập điểm Excel
          </Button>
        )}
      </Space>
      <input
        hidden
        ref={input}
        type="file"
        accept=".xlsx"
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = '';
          if (file) action('upload', file);
        }}
      />
      <Modal
        title="Kiểm tra điểm trước khi lưu"
        width={760}
        open={!!preview}
        onCancel={() => !busy && setPreview(null)}
        cancelText="Đóng"
        okText={'Lưu ' + count + ' bài'}
        okButtonProps={{ disabled: invalid || !count || locked }}
        confirmLoading={busy === 'save'}
        onOk={() => action('save')}
      >
        <p>
          {room} · Học phần {project.hocPhan} · {project.title}
        </p>
        <Alert
          showIcon
          type={invalid ? 'error' : 'info'}
          message={
            invalid
              ? 'Có ' + preview.errors.length + ' lỗi. Sửa file rồi nhập lại. Chưa lưu bài nào.'
              : count
                ? 'Chỉ lưu các thay đổi dưới đây. Công bố điểm là bước riêng.'
                : 'Không có thay đổi để lưu.'
          }
        />
        <div className="cp-grade-review">
          {preview?.errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
          {preview?.changes.map(({ s, patch, name, members, line, detail }) => (
            <article key={s.key}>
              <strong>{line.startsWith('Dòng ') ? line + ' · ' + name : line}</strong>{' '}
              <span>
                {patch.teacherScoreTotal != null
                  ? (s.teacherScoreTotal ?? '—') + ' → ' + patch.teacherScoreTotal
                  : 'Giữ nguyên điểm'}
              </span>
              <div>
                {members} · {s.projectName}
              </div>
              {detail.map((v, i) => (
                <div key={i}>{v}</div>
              ))}
              {patch.teacherFeedback && (
                <p>
                  {s.teacherFeedback && (
                    <>
                      Cũ · {s.teacherFeedback}
                      <br />
                    </>
                  )}
                  Nhận xét mới · {patch.teacherFeedback}
                </p>
              )}
            </article>
          ))}
        </div>
      </Modal>
    </div>
  );
}
