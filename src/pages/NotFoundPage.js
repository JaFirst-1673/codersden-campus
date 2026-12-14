import React from 'react';
import { Button } from 'antd';
import ContentArt from '../components/common/ContentArt';
import { HomeOutlined } from '../theme/outlinedIcons';
import { useNavigate } from 'react-router-dom';
import PageState from '../components/common/PageState';

export default function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <PageState
      title="Đường dẫn không còn khả dụng"
      description="Kiểm tra lại địa chỉ hoặc quay về trang chủ để tiếp tục."
      icon={<ContentArt name="search" />}
      actions={<>
        <Button onClick={() => navigate(-1)}>Quay lại</Button>
        <a href="/" className="ant-btn ant-btn-primary"><HomeOutlined /> Về trang chủ</a>
      </>}
    />
  );
}
