import ContentEmpty from '../common/ContentEmpty';
/**
 * DashboardAnalytics.js
 * Analytics dashboard for admin with charts
 */

import React, { useState, useEffect } from 'react';
import { Card, Row, Col, Progress, Tag, Space, Typography, Spin, Timeline } from 'antd';
import { CheckCircleOutlined, FireOutlined, LoadingOutlined } from '@ant-design/icons';
import { FileTextOutlined, ClockCircleOutlined, RiseOutlined, BookOutlined } from '../../theme/outlinedIcons';
import { analyticsService } from '../../services/firebase/courseProgressService';
import { useAuth } from '../../context/UserContext';

const { Text, Title } = Typography;

// Stat Card
const StatCard = ({ title, value, icon, color, sub }) => (
  <Card style={{ borderRadius: 10, height: '100%' }} bodyStyle={{ padding: 20 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
      <div>
        <Text type="secondary" style={{ fontSize: 13 }}>{title}</Text>
        <Title level={2} style={{ margin: '8px 0 0', color }}>{value}</Title>
        {sub && <Text type="secondary" style={{ fontSize: 12 }}>{sub}</Text>}
      </div>
      <div style={{
        width: 56,
        height: 56,
        borderRadius: 10,
        background: `${color}15`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 24,
      }}>
        {icon}
      </div>
    </div>
  </Card>
);

// Dashboard Analytics Component
export const DashboardAnalytics = ({ userId: propUserId, showLeaderboard = true }) => {
  const { currentUser } = useAuth();
  const userId = propUserId || currentUser?.uid;

  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [weeklyStats, setWeeklyStats] = useState(null);

  useEffect(() => {
    let active = true;
    setStats(null);
    setWeeklyStats(null);
    if (!userId) return;
    setLoading(true);
    Promise.all([
      analyticsService.getDashboardStats(userId),
      analyticsService.getWeeklyStats(userId),
    ]).then(([statsData, weekly]) => {
      if (!active) return;
      setStats(statsData);
      setWeeklyStats(weekly);
    }).catch(error => {
      if (active) console.error('Failed to load analytics:', error);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [userId]);

  if (loading) {
    return (
      <Card style={{ borderRadius: 10 }}>
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Spin indicator={<LoadingOutlined style={{ fontSize: 32 }} spin />} />
          <Text type="secondary" style={{ display: 'block', marginTop: 16 }}>Đang tải phân tích...</Text>
        </div>
      </Card>
    );
  }

  return (
    <div>
      {/* Stats Grid */}
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={6}>
          <StatCard
            title="Khóa học đã hoàn thành"
            value={stats?.completedCourses || 0}
            icon={<CheckCircleOutlined />}
            color="#10b981"
            sub={`${stats?.totalCourses || 0} khóa học`}
          />
        </Col>
        <Col xs={12} sm={6}>
          <StatCard
            title="Thời gian học"
            value={stats?.totalTimeFormatted || '0h'}
            icon={<ClockCircleOutlined />}
            color="#6366f1"
            sub="Tổng thời gian học"
          />
        </Col>
        <Col xs={12} sm={6}>
          <StatCard
            title="Tiến độ trung bình"
            value={`${stats?.avgProgress || 0}%`}
            icon={<RiseOutlined />}
            color="#f59e0b"
            sub="Across all courses"
          />
        </Col>
        <Col xs={12} sm={6}>
          <StatCard
            title="Bài đã hoàn thành"
            value={weeklyStats?.totalCompletions || 0}
            icon={<FileTextOutlined />}
            color="#8b5cf6"
            sub="Trong 7 ngày qua"
          />
        </Col>
      </Row>

      {/* Charts & Activity */}
      <Row gutter={[16, 16]} style={{ marginTop: 16 }}>
        {/* Weekly Activity */}
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <FireOutlined style={{ color: '#f59e0b' }} />
                Hoạt động tuần này
              </Space>
            }
            style={{ borderRadius: 10, height: '100%' }}
          >
            {weeklyStats?.dailyStats && Object.keys(weeklyStats.dailyStats).length > 0 ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', height: 150, paddingTop: 20 }}>
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => {
                  const date = new Date();
                  date.setDate(date.getDate() - (6 - i));
                  const dateStr = date.toISOString().slice(0, 10);
                  const count = weeklyStats.dailyStats[dateStr] || 0;
                  const max = Math.max(...Object.values(weeklyStats.dailyStats));
                  const height = max > 0 ? (count / max) * 100 : 0;

                  return (
                    <div key={day} style={{ textAlign: 'center', flex: 1 }}>
                      <div style={{
                        width: '70%',
                        height: `${Math.max(height, 10)}%`,
                        background: count > 0 ? 'linear-gradient(180deg, #6366f1, #8b5cf6)' : '#e2e8f0',
                        borderRadius: '6px 6px 0 0',
                        margin: '0 auto',
                        minHeight: 8,
                        transition: 'height 0.3s ease',
                      }} />
                      <Text style={{ fontSize: 11, color: '#94a3b8', marginTop: 8, display: 'block' }}>{day}</Text>
                      <Text style={{ fontSize: 10, color: '#6366f1' }}>{count}</Text>
                    </div>
                  );
                })}
              </div>
            ) : (
              <ContentEmpty description="Chưa có hoạt động tuần này" compact />
            )}
          </Card>
        </Col>

        {/* Recent Activity */}
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <ClockCircleOutlined style={{ color: '#6366f1' }} />
                Hoạt động gần đây
              </Space>
            }
            style={{ borderRadius: 10, height: '100%' }}
          >
            {stats?.recentActivity && stats.recentActivity.length > 0 ? (
              <Timeline
                items={stats.recentActivity.slice(0, 5).map((item, i) => ({
                  color: i === 0 ? '#6366f1' : '#e2e8f0',
                  children: (
                    <div>
                      <Text strong>Đã hoàn thành bài học</Text>
                      <Text type="secondary" style={{ display: 'block', fontSize: 11 }}>
                        {item.lessonId || 'Lesson'}
                      </Text>
                      <Text type="secondary" style={{ fontSize: 10 }}>
                        {item.completedAt?.toDate?.()?.toLocaleDateString('vi-VN')}
                      </Text>
                    </div>
                  ),
                }))}
              />
            ) : (
              <ContentEmpty description="Chưa có hoạt động gần đây" compact />
            )}
          </Card>
        </Col>
      </Row>

      {/* Course Progress */}
      {showLeaderboard && (
        <Card
          title={
            <Space>
              <BookOutlined style={{ color: '#6366f1' }} />
              Tiến độ khóa học
            </Space>
          }
          style={{ borderRadius: 10, marginTop: 16 }}
        >
          <Row gutter={[16, 16]}>
            {stats?.courses?.length > 0 ? stats.courses.map((course, i) => (
              <Col xs={24} sm={12} md={8} key={i}>
                <div style={{
                  padding: 16,
                  background: '#f8fafc',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                    <Text strong>{course.name || 'Khóa học'}</Text>
                    <Tag color={course.status === 'completed' ? 'green' : 'blue'}>
                      {course.overallProgress || 0}%
                    </Tag>
                  </div>
                  <Progress
                    percent={course.overallProgress || 0}
                    showInfo={false}
                    strokeColor={{
                      '0%': '#6366f1',
                      '100%': '#8b5cf6',
                    }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {course.completedLessons || 0} bài học
                    </Text>
                    <Text type="secondary" style={{ fontSize: 11 }}>
                      {course.totalLessons || 0} bài
                    </Text>
                  </div>
                </div>
              </Col>
            )) : (
              <Col span={24}>
                <ContentEmpty description="Chưa có khóa học nào" compact />
              </Col>
            )}
          </Row>
        </Card>
      )}
    </div>
  );
};

export default DashboardAnalytics;
