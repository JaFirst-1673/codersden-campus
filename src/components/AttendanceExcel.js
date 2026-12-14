import React, { useRef, useState } from 'react';
import { Alert, Button, Modal, Select, Space, Table } from 'antd';
import { DownloadOutlined, UploadOutlined } from '../theme/outlinedIcons';
import { doc, runTransaction } from 'firebase/firestore';
import { saveAs } from 'file-saver';
import { db } from '../firebaseConfig';
import { isClassClosed, isClassLessonPaused, isStudentEligible } from '../utils/studentPause';
import { ATTENDANCE_LABELS, applyAttendanceChanges, attendanceFieldLabel, attendanceFieldValue, attendanceStatus } from '../utils/attendanceImport';
import { addAttendanceStatusList, addMultiAttendanceSheet, readAttendanceWorkbook } from '../utils/attendanceWorkbook';
import moment from 'moment';

export const canImportAttendance = (classroom, lesson) => classroom && lesson && classroom.attendanceRequired !== false
    && !isClassClosed(classroom) && lesson.status !== 'canceled'
    && !isClassLessonPaused(classroom, lesson) && Boolean(lesson.date) && moment(lesson.date).isSameOrBefore(moment(), 'day');
const eligible = (classroom, lesson, studentId) => classroom.studentIds?.includes(studentId) && isStudentEligible(classroom, studentId, lesson);
const lessonLabel = lesson => `HP ${lesson.hocPhan} · Buổi ${lesson.buoi} · ${moment(lesson.date).format('DD/MM/YYYY')}`;

export default function AttendanceExcel({ lesson, lessons = [], classroom, students }) {
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState(null);
    const [notice, setNotice] = useState(null);
    const [lessonKeys, setLessonKeys] = useState(null);
    const input = useRef(null);
    const selected = canImportAttendance(classroom, lesson) ? lesson : null;
    const available = lessons.filter(row => canImportAttendance(classroom, row));
    const keys = lessonKeys ?? (selected ? [selected.key] : []);
    const targets = available.filter(row => keys.includes(row.key));
    const canDownload = targets.some(row => students.some(student => student.email && eligible(classroom, row, student.key)));
    const updates = preview?.flatMap(batch => batch.changes.map(change => ({ ...change, lesson: batch.lesson }))) || [];
    const errors = preview?.flatMap(batch => batch.errors.map(error => ({ ...error, lesson: batch.lesson }))) || [];


    const download = async () => {
        setBusy(true);
        setNotice(null);
        try {
            const { default: ExcelJS } = await import('exceljs');
            const workbook = new ExcelJS.Workbook();
            if (targets.length > 1 || targets[0]?.key !== selected?.key) {
                addMultiAttendanceSheet(workbook, classroom, targets, students, eligible, lessonLabel);
                saveAs(new Blob([await workbook.xlsx.writeBuffer()]), 'DiemDanh_NhieuBuoi.xlsx');
                return;
            }
            const roster = students.filter(student => eligible(classroom, selected, student.key));
            const sheet = workbook.addWorksheet('DiemDanh');
            sheet.columns = [
                { header: 'STT', key: 'stt', width: 8 }, { header: 'Họ và Tên', key: 'name', width: 28 },
                { header: 'Email (KHÔNG SỬA)', key: 'email', width: 35 }, { header: 'Điểm danh (Chọn)', key: 'status', width: 23 },
                { header: 'Điểm số', key: 'score', width: 15 }, { header: 'Nhận xét', key: 'note', width: 50 },
            ];
            sheet.getRow(1).font = { bold: true };
            roster.forEach((student, index) => sheet.addRow({ stt: index + 1, name: student.displayName, email: student.email,
                status: ATTENDANCE_LABELS[attendanceStatus(selected.studentAttendance?.[student.key])],
                score: selected.studentScores?.[student.key] ?? '', note: selected.studentEvaluations?.[student.key] || '' }));
            if (roster.length) addAttendanceStatusList(sheet, `D2:D${roster.length + 1}`);
            workbook.addWorksheet('ThongTin').addRow([classroom.key, selected.key]);
            saveAs(new Blob([await workbook.xlsx.writeBuffer()]), `DiemDanh_HP${selected.hocPhan}_Buoi${selected.buoi}.xlsx`);
        } catch (error) { setNotice({ type: 'error', text: error.message }); }
        finally { setBusy(false); }
    };

    const read = async file => {
        if (!file) return;
        setBusy(true);
        setNotice(null);
        try {
            const XLSX = await import('xlsx');
            const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
            setPreview(readAttendanceWorkbook(XLSX, workbook, classroom, available, selected, students, eligible));
        } catch (error) { setNotice({ type: 'error', text: error.message }); }
        finally { setBusy(false); }
    };

    const apply = async () => {
        setBusy(true);
        setNotice(null);
        try {
            const batches = preview.filter(batch => batch.changes.length);
            await runTransaction(db, async tx => {
                const lessonRefs = batches.map(batch => doc(db, 'lessons', batch.lesson.key));
                const [classSnap, ...lessonSnaps] = await Promise.all([
                    tx.get(doc(db, 'classes', classroom.key)), ...lessonRefs.map(ref => tx.get(ref)),
                ]);
                const currentClass = classSnap.data();
                batches.forEach((batch, index) => {
                    const lesson = lessonSnaps[index].data();
                    if (!canImportAttendance(currentClass, lesson) || lesson.classId !== classroom.key || lesson.date !== batch.lesson.date ||
                        batch.changes.some(change => !eligible(currentClass, lesson, change.studentId))) {
                        throw new Error('Lớp, buổi học hoặc danh sách học viên đã thay đổi. Hãy kiểm tra lại file.');
                    }
                    const changes = applyAttendanceChanges(lesson, batch.changes);
                    const hasAttendance = Object.values(changes.studentAttendance || lesson.studentAttendance || {}).some(status => attendanceStatus(status) !== 'unmarked');
                    if (hasAttendance && lesson.status !== 'completed') Object.assign(changes, { status: 'completed', completedAt: lesson.completedAt || new Date() });
                    tx.update(lessonRefs[index], changes);
                });
            });
            setNotice({ type: 'success', text: `Đã cập nhật ${updates.length} lượt học viên trong ${batches.length} buổi.` });
            setPreview(null);
        } catch (error) { setNotice({ type: 'error', text: error.message }); }
        finally { setBusy(false); }
    };

    return <section aria-label="Điểm danh Excel" className="cd-attendance-excel">
        <Space wrap size={6}>
            {available.length > 1 && students.length > 0 && <Select mode="multiple" aria-label="Buổi học trong mẫu Excel" value={keys} onChange={setLessonKeys}
                options={available.map(row => ({ value: row.key, label: lessonLabel(row) }))} optionFilterProp="label"
                placeholder="Chọn các buổi cho mẫu Excel" maxTagCount={1} style={{ width: 'min(270px, 100%)' }} disabled={busy} />}
            <Button icon={<DownloadOutlined />} disabled={busy || !canDownload} onClick={download}>Tải mẫu Excel</Button>
            <Button icon={<UploadOutlined />} disabled={busy || !available.length || !students.length} onClick={() => input.current.click()}>Nhập Excel</Button>
            <input hidden ref={input} type="file" accept=".xls,.xlsx" aria-label="File điểm danh Excel" onChange={event => {
                void read(event.target.files[0]); event.target.value = '';
            }} />
        </Space>
        {notice && !preview && <Alert type={notice.type} message={notice.text} showIcon style={{ marginTop: 10 }} />}
        <Modal open={Boolean(preview)} title="Kiểm tra thay đổi điểm danh" width={760} onCancel={() => setPreview(null)}
            okText="Lưu thay đổi" cancelText="Đóng" onOk={apply} confirmLoading={busy} maskClosable={!busy}
            closable={!busy} keyboard={!busy} cancelButtonProps={{ disabled: busy }} okButtonProps={{ disabled: !updates.length }}>
            {preview && <>
                <p>{preview.length} buổi trong file · {updates.length} lượt học viên có thay đổi</p>
                {notice && <Alert type={notice.type} message={notice.text} showIcon />}
                {errors.length > 0 && <Alert showIcon type="warning" message={`${errors.length} mục không hợp lệ sẽ được bỏ qua`}
                    description={<ul style={{ maxHeight: 140, overflow: 'auto' }}>{errors.map(error =>
                        <li key={`${error.lesson.key}:${error.row}`}>{lessonLabel(error.lesson)} · Dòng {error.row} · {error.problem}</li>)}</ul>} />}
                <Table size="small" rowKey={row => `${row.lesson.key}:${row.studentId}`} dataSource={updates} pagination={{ pageSize: 8 }}
                    locale={{ emptyText: 'Không có thay đổi để lưu.' }} columns={[
                        { title: 'Học viên', dataIndex: 'name', width: '28%' },
                        { title: 'Buổi học', render: (_, row) => lessonLabel(row.lesson) },
                        { title: 'Thay đổi', render: (_, row) => row.fields.map(({ field, before, after }) => <div key={field}>
                            <strong>{attendanceFieldLabel(field)}</strong> · {attendanceFieldValue(field, before)} → {attendanceFieldValue(field, after)}
                        </div>) },
                    ]} />
            </>}
        </Modal>
    </section>;
}
