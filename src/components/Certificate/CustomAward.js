import React, { useState } from 'react';
import { Select, Input, Checkbox, Button } from 'antd';
import { hasRole } from '../../utils/roles';
import { Art, sample } from './AwardArt';
export default function CustomAward({ cfg, users = [], busy, finish, options, open }) {
  const [data, set] = useState({ layout: 'completion', wording: 'được ghi nhận thành tích trong' });
  const patch = (values) => set({ ...data, confirmed: false, ...values });
  const students = users.filter((u) => hasRole(u, 'student'));
  const student = students.find((u) => u.key === data.studentId);
  const item = {
    ...sample(cfg.current.design),
    category: 'custom',
    ...data,
    studentName: student?.displayName || 'Tên học viên',
    customTitle: data.customTitle || 'Tên chứng chỉ',
    courseName: data.courseName || 'Hoạt động',
    skills: data.skills || 'Điều kiện đã đạt',
    completedAt: data.date || new Date(),
  };
  return (
    <div className="awardStudio">
      <section className="awardPanel">
        <h2>Cấp tùy chỉnh</h2>
        <p>
          Chỉ áp dụng cho lần cấp này. Tiêu chí sẽ hiển thị trên chứng chỉ và trang xác minh. Không nhập dữ liệu
          riêng tư.
        </p>
        <label>
          Học viên
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="Tìm học viên"
            options={students.map((u) => ({ value: u.key, label: u.displayName + ' · ' + (u.email || u.key) }))}
            onChange={(studentId) => patch({ studentId })}
          />
        </label>
        <label>
          Bố cục
          <Select value={data.layout} options={options} onChange={(layout) => patch({ layout })} />
        </label>
        {Object.entries({
          customTitle: ['Tên chứng chỉ', 64],
          subtitle: ['Tiêu đề tiếng Anh (tùy chọn)', 70],
          wording: ['Lời ghi nhận', 90],
          courseName: ['Hoạt động hoặc thành tích', 100],
          skills: ['Điều kiện đã đạt', 120],
        }).map(([key, [name, max]]) => (
          <label key={key}>
            {name}
            <Input maxLength={max} value={data[key]} onChange={(e) => patch({ [key]: e.target.value })} />
          </label>
        ))}
        <label>
          Ngày hoàn thành · mặc định hôm nay
          <Input type="date" onChange={(e) => patch({ date: e.target.value })} />
        </label>
        <Checkbox checked={!!data.confirmed} onChange={(e) => patch({ confirmed: e.target.checked })}>
          Tôi xác nhận học viên đã học tốt và đạt điều kiện ghi trên chứng chỉ.
        </Checkbox>
        <Button
          loading={busy}
          type="primary"
          disabled={
            !student ||
            !data.confirmed ||
            !['customTitle', 'courseName', 'wording', 'skills'].every((key) => data[key]?.trim())
          }
          onClick={() => finish('custom', { ...data, studentName: student.displayName })}
        >
          Cấp chứng chỉ tùy chỉnh
        </Button>
      </section>
      <div>
        <section className="awardPanel awardSticky">
          <Art c={item} large />
          <Button onClick={() => open(item)}>Xem và tải thử</Button>
        </section>
      </div>
    </div>
  );
}
