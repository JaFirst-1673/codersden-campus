import React, { useEffect, useState } from 'react';
import { Alert, App, Form, Input, Modal, Select } from 'antd';
import { collection, doc, FieldPath, getDocs, query, runTransaction, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';
import { studentPauseDate } from '../utils/studentPause';

export default function StudentPauseModal({ student, classes, actor, onClose }) {
    const { message } = App.useApp();
    const [classId, setClassId] = useState(classes.length === 1 ? classes[0].key : undefined);
    const [lessons, setLessons] = useState(null);
    const [lessonId, setLessonId] = useState();
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const classroom = classes.find(item => item.key === classId);
    const leave = classroom?.studentStatuses?.[student.key]?.leave;
    const selected = lessons?.find(lesson => lesson.key === lessonId);

    useEffect(() => {
        if (!classId) return;
        let active = true;
        setLessons(null);
        setError('');
        getDocs(query(collection(db, 'lessons'), where('classId', '==', classId))).then(snapshot => {
            if (!active) return;
            setLessons(snapshot.docs.map(item => ({ ...item.data(), key: item.id }))
                .filter(item => item.status !== 'canceled' && Number(item.hocPhan) > 0 && Number(item.buoi) > 0
                    && studentPauseDate(item.date ?? item.scheduledDate))
                .sort((a, b) => Number(a.hocPhan) - Number(b.hocPhan) || Number(a.buoi) - Number(b.buoi)));
        }).catch(() => { if (active) setError('Chưa tải được lịch học của lớp.'); });
        return () => { active = false; };
    }, [classId]);

    async function save() {
        if (!selected || saving) return;
        setSaving(true);
        setError('');
        try {
            await runTransaction(db, async transaction => {
                const classRef = doc(db, 'classes', classId);
                const [classSnapshot, lessonSnapshot] = await Promise.all([
                    transaction.get(classRef), transaction.get(doc(db, 'lessons', selected.key)),
                ]);
                const current = classSnapshot.data();
                const lesson = lessonSnapshot.data();
                const date = studentPauseDate(lesson?.date ?? lesson?.scheduledDate);
                if (!current?.studentIds?.includes(student.key) || lesson?.classId !== classId ||
                    lesson.status === 'canceled' || current.studentStatuses?.[student.key]?.status === 'withdrawn' || !date || !(Number(lesson.hocPhan) > 0) || !(Number(lesson.buoi) > 0)) {
                    throw new Error('Lớp hoặc buổi học đã thay đổi. Hãy tải lại và chọn lại buổi.');
                }
                const entry = current.studentStatuses?.[student.key];
                transaction.update(classRef, new FieldPath('studentStatuses', student.key), {
                    ...entry, status: 'paused',
                    leave: { lessonId: selected.key, hocPhan: Number(lesson.hocPhan), buoi: Number(lesson.buoi), date },
                    updatedAt: new Date(), updatedBy: actor?.auth?.uid || null,
                    updatedByName: actor?.firestore?.displayName || null,
                });
            });
            message.success('Đã lưu mốc bảo lưu.');
            onClose();
        } catch (err) { setError(err.message || 'Chưa lưu được bảo lưu.'); }
        finally { setSaving(false); }
    }

    return <Modal open centered title={`Bảo lưu · ${student.displayName || student.email}`} onCancel={() => !saving && onClose()}
        onOk={save} okText="Lưu bảo lưu" cancelText="Hủy" confirmLoading={saving} closable={!saving}
        okButtonProps={{ disabled: !selected }} cancelButtonProps={{ disabled: saving }}>
        <Form layout="vertical">
            <Form.Item label="Lớp học" required>
                <Select aria-label="Lớp học" placeholder="Chọn lớp" value={classId} disabled={saving}
                    options={classes.map(item => ({ value: item.key, label: item.className || item.key }))}
                    onChange={value => { setClassId(value); setLessonId(undefined); }} />
            </Form.Item>
            {leave && <Alert showIcon type="info"
                message={`Mốc đã lưu · Học phần ${leave.hocPhan} · Buổi ${leave.buoi} · ${leave.date.split('-').reverse().join('/')}`} />}
            <Form.Item label="Học phần và buổi bắt đầu bảo lưu" required>
                <Select aria-label="Học phần và buổi bắt đầu bảo lưu" showSearch optionFilterProp="label"
                    value={lessonId} onChange={setLessonId} disabled={!classId || saving} loading={Boolean(classId && !lessons && !error)}
                    placeholder="Chọn buổi học" notFoundContent="Chưa có buổi học có ngày trong lớp này"
                    options={(lessons || []).map(lesson => ({
                        value: lesson.key, label: `Học phần ${lesson.hocPhan} · Buổi ${lesson.buoi} · ${studentPauseDate(lesson.date ?? lesson.scheduledDate).split('-').reverse().join('/')}`,
                    }))} />
            </Form.Item>
            {selected && <Form.Item label="Ngày bắt đầu bảo lưu">
                <Input readOnly value={studentPauseDate(selected.date ?? selected.scheduledDate).split('-').reverse().join('/')} />
            </Form.Item>}
            {error && <Alert showIcon type="error" message={error} />}
        </Form>
    </Modal>;
}
