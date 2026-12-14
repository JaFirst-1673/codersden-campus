import { externalUrl } from '../utils/externalUrl';
import ContentArt from '../components/common/ContentArt';
import PageState from '../components/common/PageState';
import { sanitizeRichHtml } from '../utils/sanitizeRichHtml';
/* --- File: src/pages/PublicVotePage.js --- */
import React, { useState, useEffect, useMemo } from 'react';
import { Alert, Button, Col, message, Row, Tag } from 'antd';
import { CheckCircleOutlined, GithubOutlined, LikeFilled } from '@ant-design/icons';
import { CodeOutlined, GlobalOutlined, TrophyOutlined } from '../theme/outlinedIcons';
import { useAuth } from '../context/UserContext';
import { getFunctions, httpsCallable } from 'firebase/functions';
 
import { Link, useLocation, useSearchParams } from 'react-router-dom';

function PublicVotePage() {
    const [searchParams] = useSearchParams();
    const location = useLocation();
    const { userData, hasRole } = useAuth();
    const canVote = Boolean(userData && hasRole('student'));
    const classId = searchParams.get('classId');
    const hocPhan = searchParams.get('hocPhan') ? parseInt(searchParams.get('hocPhan')) : null;

    const [loading, setLoading] = useState(true);
    const [project, setProject] = useState(null);
    const [submissions, setSubmissions] = useState([]);
    const [votedIds, setVotedIds] = useState([]);
    const [loadingError, setLoadingError] = useState(false);
    const [voting, setVoting] = useState(null);

    useEffect(() => {
        if (!classId || !hocPhan) { setProject(null); setLoading(false); return undefined; }
        let active = true;
        setLoading(true);
        setLoadingError(false);
        const load = async () => {
            try {
                const { data } = await httpsCallable(getFunctions(), 'publicProjectVoting')({ action: 'list', classId, hocPhan });
                if (!active) return;
                setProject(data.project);
                setSubmissions(data.submissions);
            } catch {
                if (active) setLoadingError(true);
            } finally {
                if (active) setLoading(false);
            }
        };
        load();
        return () => { active = false; };
    }, [classId, hocPhan]);

    const handleVote = async submission => {
        if (!canVote || voting || votedIds.includes(submission.key)) return;
        setVoting(submission.key);
        try {
            const { data } = await httpsCallable(getFunctions(), 'publicProjectVoting')({
                action: 'vote', projectId: project.key, submissionId: submission.key, active: true,
            });
            setVotedIds(ids => [...ids, submission.key]);
            setSubmissions(items => items.map(item => item.key === submission.key ? { ...item, voteCount: data.voteCount } : item));
            message.success('Đã ghi nhận bình chọn.');
        } catch (error) {
            message.error(error.message || 'Chưa ghi nhận được bình chọn.');
        } finally { setVoting(null); }
    };

    const maxVotes = useMemo(() => Math.max(...submissions.map(s => s.voteCount || 0), 0), [submissions]);

    if (loading) return <PageState title="Đang tải phòng triển lãm" busy />;
    if (loadingError) return <PageState title="Chưa tải được phiên bình chọn" description="Kiểm tra kết nối rồi thử lại." error
        actions={<Button type="primary" onClick={() => window.location.reload()}>Thử lại</Button>} />;
    if (!project) return <PageState title="Chưa có phiên bình chọn công khai"
        description="Kiểm tra đường dẫn hoặc liên hệ người tổ chức để biết lịch bình chọn." />;

    return (
        <div className="aurora-theme-wrapper" style={{ minHeight: '100vh', fontFamily: "var(--ui-font, Inter, sans-serif)", paddingBottom: 60 }}>
            
            <section className="cd-vote-overview cd-information-panel cd-academic-highlight">
                <div>
                    <h2 className="cd-content-heading"><ContentArt name="project" /> {project.title}</h2>
                    {project.description && <div className="cd-vote-description" dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(project.description) }} />}
                </div>
                <div className="cd-vote-count"><strong>{submissions.length}</strong><span>Đồ án</span></div>
            </section>

            {/* --- MAIN CONTENT (VOTE GALLERY) --- */}
            <div className="cd-vote-gallery">
                {!canVote && <Alert type="info" style={{ marginBottom: 16 }}
                    message={userData ? 'Học viên thuộc lớp có thể bình chọn.' : <>
                        <Link to="/login" state={{ from: location.pathname + location.search }}>Đăng nhập Campus</Link> bằng tài khoản học viên của lớp để bình chọn.
                    </>} />}
                {submissions.length === 0 ? (
                    <PageState title="Chưa có đồ án" description="Đồ án sẽ xuất hiện khi được gửi vào phiên bình chọn." />
                ) : (
                    <Row gutter={[16, 16]}>
                        {submissions.map(item => {
                            const isVoted = votedIds.includes(item.key);
                            const isTop = item.voteCount > 0 && item.voteCount === maxVotes;
                            return (
                                <Col xs={24} sm={12} lg={8} key={item.key}>
                                    <article className="cd-vote-entry cd-information-panel">
                                        <div className="cd-vote-entry-title">
                                            <span className="cd-state-icon" aria-hidden="true"><CodeOutlined /></span>
                                            {isTop && <Tag color="gold" icon={<TrophyOutlined />}>Đang dẫn đầu</Tag>}
                                            <h3>{item.projectName || 'Đồ án'}</h3>
                                        </div>
                                        <div className="cd-vote-entry-body">
                                            <p>{item.description || item.summary || 'Đồ án chưa có mô tả.'}</p>
                                            {item.membersNames?.length > 0 && <p>{item.membersNames.join(', ')}</p>}
                                        </div>
                                        <div className="cd-vote-entry-actions">
                                            {externalUrl(item.linkDemo) && <Button icon={<GlobalOutlined />} href={externalUrl(item.linkDemo)} target="_blank" rel="noopener noreferrer">Xem sản phẩm</Button>}
                                            {externalUrl(item.linkCode) && <Button icon={<GithubOutlined />} href={externalUrl(item.linkCode)} target="_blank" rel="noopener noreferrer">Xem mã nguồn</Button>}
                                            <Button type={isVoted ? 'default' : 'primary'} aria-pressed={isVoted}
                                                icon={isVoted ? <CheckCircleOutlined /> : <LikeFilled />}
                                                disabled={!canVote} loading={voting === item.key} onClick={() => handleVote(item)}>
                                                {isVoted ? 'Đã Thả Tim' : 'Thả Tim'} <span>· {item.voteCount || 0}</span>
                                            </Button>
                                        </div>
                                    </article>
                                </Col>
                            );
                        })}
                    </Row>
                )}
            </div>

        </div>
    );
}

export default PublicVotePage;