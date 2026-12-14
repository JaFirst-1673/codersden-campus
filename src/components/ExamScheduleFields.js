import React from 'react';
import { Col, DatePicker, Form, Row } from 'antd';

export default function ExamScheduleFields({ lockOpen = false }) {
    return (
        <Row gutter={14}>
            <Col xs={24} sm={12}>
                <Form.Item name="dueDate" label="Giờ mở đề" rules={[{ required: true, message: 'Chọn giờ mở đề.' }]}>
                    <DatePicker disabled={lockOpen} size="large" showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
                </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
                <Form.Item name="closesAt" label="Hạn vào thi" dependencies={['dueDate']}
                    extra="Đến mốc này, hệ thống ngừng nhận lượt bắt đầu mới. Học sinh đã bắt đầu vẫn làm đủ thời lượng."
                    rules={[{ required: true, message: 'Chọn hạn vào thi.' }, ({ getFieldValue }) => ({
                        validator(_, close) {
                            const open = getFieldValue('dueDate');
                            return close && open && !close.isAfter(open)
                                ? Promise.reject(new Error('Hạn vào thi phải sau giờ mở đề.'))
                                : Promise.resolve();
                        },
                    })]}>
                    <DatePicker size="large" showTime format="DD/MM/YYYY HH:mm" style={{ width: '100%' }} />
                </Form.Item>
            </Col>
        </Row>
    );
}
