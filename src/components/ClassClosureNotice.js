import React from 'react';
import { Alert } from 'antd';
import { isClassClosed } from '../utils/studentPause';

export default function ClassClosureNotice({ classes = [], studentId }) {
    if (!studentId) return null;
    const closedClasses = classes.filter(classroom =>
        classroom.studentIds?.includes(studentId) && isClassClosed(classroom));
    if (!closedClasses.length) return null;
    return <Alert showIcon type="warning" style={{ marginBottom: 16 }}
        message={closedClasses.length === 1 ? `${closedClasses[0].className} đang tạm đóng` : 'Các lớp đang tạm đóng'}
        description={<>
            {closedClasses.length > 1 && <div>{closedClasses.map(classroom => classroom.className).join(' · ')}</div>}
            {closedClasses.some(classroom => classroom.attendanceRequired !== false)
                && 'Các buổi trong thời gian tạm đóng được miễn điểm danh.'}
        </>} />;
}
