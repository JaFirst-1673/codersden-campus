import React, { useState } from 'react';
import { Button, Input } from 'antd';
import { SearchOutlined } from '../../theme/outlinedIcons';
import { getRoles } from '../../utils/roles';
import { PersonLabel } from '../common/PersonAvatar';

export default function StudentAutocomplete({ students, onSelect, placeholder, selectedStudent }) {
    const [query, setQuery] = useState('');
    const search = query.trim().toLocaleLowerCase('vi');
    const matches = search && !selectedStudent ? students.filter(student =>
        getRoles(student).includes('student') && [student.displayName, student.email, student.studentCode]
            .some(value => String(value || '').toLocaleLowerCase('vi').includes(search))
    ).slice(0, 10) : [];

    return (
        <>
            <Input aria-label="Học viên nhận chứng chỉ" prefix={<SearchOutlined />} placeholder={placeholder}
                value={selectedStudent?.displayName || query} allowClear onChange={event => {
                    setQuery(event.target.value);
                    onSelect(null);
                }} />
            {search && !selectedStudent && (
                <div className="cd-certificate-student-options" aria-label="Kết quả tìm học viên">
                    {matches.length === 0 ? <span>Không tìm thấy học viên.</span> : matches.map(student => (
                        <Button key={student.key} onClick={() => { setQuery(''); onSelect(student); }}>
                            <PersonLabel name={student.displayName} photoURL={student.photoURL}><strong>{student.displayName}</strong></PersonLabel>
                            <span>{student.email}</span>
                        </Button>
                    ))}
                </div>
            )}
        </>
    );
}
