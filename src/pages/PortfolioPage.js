import { memberScore } from '../utils/gradebookProjects';
import { REPORT_SESSIONS } from '../utils/reportSchedule';
import { externalUrl } from '../utils/externalUrl';
import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Modal, Spin, message  } from 'antd';
import Avatar from '../components/common/CampusAvatar';
import { ArrowRightOutlined, CopyOutlined, GithubOutlined, LinkedinFilled, PrinterOutlined, SyncOutlined } from '@ant-design/icons';
import { CodeOutlined, GlobalOutlined } from '../theme/outlinedIcons';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { collection, doc, getDoc, getDocs, query, runTransaction, setDoc, where } from 'firebase/firestore';
import PortfolioCvEditor, { cvSectionLabels, portfolioCv } from '../components/PortfolioCvEditor';
import BrandLogo from '../components/BrandLogo';
import ContentEmpty from '../components/common/ContentEmpty';
import { useAuth } from '../context/UserContext';
import { db } from '../firebaseConfig';
import { listLearnerCapstoneSubmissions } from '../services/firebase/capstoneLearner';
import { hasRole as hasRoleUtil } from '../utils/roles';
import '../styles/portfolioPage.css';

const PHASES = [
    { range: [1, 4], label: 'Nền tảng Python', tech: ['Python', 'Thuật toán', 'OOP'] },
    { range: [5, 6], label: 'Thiết kế & Frontend', tech: ['Figma', 'HTML/CSS', 'JavaScript'] },
    { range: [7, 8], label: 'Backend Django', tech: ['Django', 'REST API', 'PostgreSQL'] },
    { range: [9, 11], label: 'Dự án doanh nghiệp', tech: ['Full-stack', 'Deployment', 'Agile'] },
    { range: [12, 12], label: 'Ôn thi PCAP', tech: ['Python'] },
];

const getPhase = hp => PHASES.find(({ range: [start, end] }) => hp >= start && hp <= end);
const scoreFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

function scoreValue(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d+(?:[.,]\d+)?$/.test(value.trim()))) return null;
    const score = Number(String(value).replace(',', '.'));
    return Number.isFinite(score) && score >= 0 && score <= 10 ? score : null;
}




async function aggregatePortfolioData(studentId, manager) {
    const studentSnap = await getDoc(doc(db, 'users', studentId));
    if (!studentSnap.exists()) throw new Error('Không tìm thấy học sinh.');
    const student = studentSnap.data();

    // ── Đồ án cuối học phần ──
    const submissions = manager
        ? (await getDocs(query(collection(db, 'capstone_submissions'), where('memberIds', 'array-contains', studentId))))
            .docs.map(document => ({ ...document.data(), key: document.id }))
        : await listLearnerCapstoneSubmissions();

    const projects = [];
    for (const sub of submissions) {
        if (!sub.projectId) continue;
        const projSnap = await getDoc(doc(db, 'capstone_projects', sub.projectId));
        if (!projSnap.exists()) continue;
        const proj = projSnap.data();
        projects.push({
            projectId: sub.projectId,
            hocPhan: proj.hocPhan || 0,
            title: proj.title || sub.projectName || 'Đồ án',
            projectName: sub.projectName || '',
            score: memberScore(sub, studentId),
            linkDemo: sub.linkDemo || '',
            linkCode: sub.linkCode || '',
            summary: sub.summary || '',
            solution: sub.solution || '',
            feedback: sub.isPublished === true ? (sub.teacherFeedback || '') : '',
        });
    }
    projects.sort((a, b) => a.hocPhan - b.hocPhan);

    const scored = projects.map(project => scoreValue(project.score)).filter(score => score !== null);
    const avgScore = scored.length ? (scored.reduce((sum, score) => sum + score, 0) / scored.length) : null;

    // ── GPA từng học phần (từ báo cáo cuối kỳ buổi 12) ──
    const gpaByHP = {};
    try {
        const classesSnap = await getDocs(query(collection(db, 'classes'), where('studentIds', 'array-contains', studentId)));
        if (!classesSnap.empty) {
            const classIds = classesSnap.docs.map(d => d.id);
            const batches = [];
            for (let index = 0; index < classIds.length; index += 10) {
                batches.push(getDocs(query(
                    manager ? collection(db, 'lessons') : collection(db, 'learnerLessons', studentId, 'items'),
                    where('classId', 'in', classIds.slice(index, index + 10)),
                    where('buoi', 'in', REPORT_SESSIONS)
                )));
            }
            const reports = await Promise.all(batches);
            reports.flatMap(report => report.docs).forEach(d => {
                const lesson = d.data();
                const rep = lesson.periodicStudentReports?.[studentId];
                const gpa = scoreValue(rep?.finalSummary?.gpa10);
                if (rep?.isPublished === true && gpa !== null && lesson.hocPhan) {
                    // ưu tiên buổi lớn nhất (dữ liệu cuối cùng, đầy đủ nhất) trong HP đó
                    const existing = gpaByHP[lesson.hocPhan];
                    if (!existing || lesson.buoi > existing.buoi) {
                        gpaByHP[lesson.hocPhan] = { gpa, buoi: lesson.buoi };
                    }
                }
            });
        }
    } catch (e) { /* im lặng bỏ qua nếu không đủ quyền hoặc lỗi truy vấn phụ */ }

    const gpaSimplified = {};
    Object.entries(gpaByHP).forEach(([hp, v]) => { gpaSimplified[hp] = v.gpa; });

    // ── Tech stack tổng hợp theo các giai đoạn có dữ liệu ──
    const touchedHPs = new Set([...projects.map(p => p.hocPhan), ...Object.keys(gpaSimplified).map(Number)]);
    const phasesCovered = [...new Set([...touchedHPs].map(hp => getPhase(hp)?.label).filter(Boolean))];
    const techStack = [...new Set(PHASES.filter(ph => [...touchedHPs].some(hp => hp >= ph.range[0] && hp <= ph.range[1])).flatMap(ph => ph.tech))];

    return {
        displayName: student.displayName || 'Học viên',
        photoURL: student.photoURL || '',
        bio: student.bio || '',
        githubUrl: student.githubUrl || '',
        linkedinUrl: student.linkedinUrl || '',
        projects,
        gpaByHP: gpaSimplified,
        techStack,
        stats: {
            totalProjects: projects.length,
            avgScore: avgScore !== null ? avgScore.toFixed(1) : '—',
            phasesCompleted: phasesCovered.length,
        },
        publishedAt: new Date().toISOString(),
    };
}

function ExternalLink({ url, icon, children, className }) {
    const href = externalUrl(url);
    return href && <a href={href} className={className} target="_blank" rel="noopener noreferrer">{icon}{children}</a>;
}

function ProjectCard({ project, featured = false }) {
    const score = scoreValue(project.score);
    const phase = getPhase(project.hocPhan);
    const moduleLabel = [Number(project.hocPhan) > 0 && `Học phần ${project.hocPhan}`, phase?.label].filter(Boolean).join(' · ');
    return (
        <article className={`pf-project${featured ? ' pf-project--featured' : ''}`}>
            <header className="pf-project-heading">
                <div>
                    {featured && <span className="pf-project-feature">Đồ án nổi bật</span>}
                    {moduleLabel && <p className="pf-project-module">{moduleLabel}</p>}
                    <h3>{project.projectName || project.title || 'Đồ án'}</h3>
                </div>
                {score !== null && <div className="pf-project-score" aria-label={`${scoreFormat.format(score)} trên 10 điểm`}>
                    <strong>{scoreFormat.format(score)}</strong><span>/ 10</span>
                </div>}
            </header>
            {project.summary && <p className="pf-project-summary">{project.summary}</p>}
            {(externalUrl(project.linkDemo) || externalUrl(project.linkCode)) && <div className="pf-project-links">
                <ExternalLink url={project.linkDemo} className="pf-demo" icon={<GlobalOutlined aria-hidden="true" />}>Xem demo</ExternalLink>
                <ExternalLink url={project.linkCode} icon={<GithubOutlined aria-hidden="true" />}>Mã nguồn</ExternalLink>
            </div>}
            {(project.solution || project.feedback) && <dl className="pf-project-details">
                {project.solution && <div><dt>Giải pháp và tính năng</dt><dd>{project.solution}</dd></div>}
                {project.feedback && <div><dt>Nhận xét của giáo viên</dt><dd>{project.feedback}</dd></div>}
            </dl>}
        </article>
    );
}

function AcademicPerformance({ grades, projectGrades }) {
    return (
        <section className="pf-panel" id="portfolio-results" aria-labelledby="portfolio-results-heading">
            <h2 id="portfolio-results-heading">Kết quả học tập</h2>
            {grades.length ? <ul className="pf-grades">
                {grades.map(([module, score]) => (
                    <li key={module}>
                        <span>Học phần {module}</span>
                        <meter min="0" max="10" value={score} aria-label={`Điểm học phần ${module}`} />
                        <strong>{scoreFormat.format(score)}<span> / 10</span></strong>
                    </li>
                ))}
            </ul> : <p className="pf-muted">Chưa có điểm học phần được công bố trên hồ sơ.</p>}
            {projectGrades.length > 0 && <>
                <h3>Điểm trung bình đồ án theo học phần</h3>
                <ul className="pf-grades">
                    {projectGrades.map(([module, score]) => <li key={module}>
                        <span>Học phần {module}</span>
                        <meter min="0" max="10" value={score} aria-label={`Điểm trung bình đồ án học phần ${module}`} />
                        <strong>{scoreFormat.format(score)}<span> / 10</span></strong>
                    </li>)}
                </ul>
            </>}
        </section>
    );
}

function PortfolioPage() {
    const { studentId } = useParams();
    const { userData, allUsers = [], privacyAccepted } = useAuth();
    const [messageApi, contextHolder] = message.useMessage();

    const [loading, setLoading] = useState(true);
    const [portfolio, setPortfolio] = useState(null);
    const [publishing, setPublishing] = useState(false);
    const [confirmUnpublish, setConfirmUnpublish] = useState(false);
    const [editor, setEditor] = useState(null);
    const [openingEditor, setOpeningEditor] = useState(false);

    const currentUserId = userData?.auth?.uid;
    const manager = hasRoleUtil(userData?.firestore, 'admin');
    const canEdit = privacyAccepted && currentUserId && (currentUserId === studentId || manager);

    const loadPublicPortfolio = useCallback(async () => {
        setLoading(true);
        setPortfolio(null);
        try {
            const response = await httpsCallable(getFunctions(), 'readPublicPortfolio')({ studentId });
            setPortfolio(response.data);
        } catch (e) {
            messageApi.error('Không thể tải portfolio.');
        } finally {
            setLoading(false);
        }
    }, [studentId, messageApi]);

    useEffect(() => { if (studentId) loadPublicPortfolio(); }, [studentId, loadPublicPortfolio]);

    const portfolioName = portfolio?.displayName;
    useEffect(() => {
        const previousTitle = document.title;
        document.title = portfolioName ? `${portfolioName} · Hồ sơ học tập · Coder’s Den` : 'Hồ sơ học tập · Coder’s Den';
        return () => { document.title = previousTitle; };
    }, [portfolioName]);

    const handlePublish = async (cv) => {
        if (!window.confirm('Ai có liên kết đều có thể xem hồ sơ này. Chỉ tiếp tục khi bạn có quyền chia sẻ thông tin và nội dung xuất hiện trong hồ sơ.')) return;
        setPublishing(true);
        messageApi.loading({ content: 'Đang tổng hợp dữ liệu đồ án & học tập...', key: 'pub', duration: 0 });
        try {
            const data = await aggregatePortfolioData(studentId, manager);
            const update = { ...data, published: true, ...(cv ? { cv } : {}) };
            const fields = {
                ...update, ...(cv ? { cvDraft: cv } : {}),
            };
            await setDoc(doc(db, 'student_portfolios', studentId), fields, { mergeFields: Object.keys(fields) });
            setPortfolio(previous => ({ ...previous, ...update }));
            setEditor(null);
            messageApi.success({ content: 'Đã cập nhật Portfolio công khai!', key: 'pub', duration: 3 });
        } catch (e) {
            messageApi.error({ content: 'Lỗi: ' + e.message, key: 'pub', duration: 3 });
        } finally {
            setPublishing(false);
        }
    };

    const openEditor = async () => {
        setOpeningEditor(true);
        try {
            const snapshot = await getDoc(doc(db, 'student_portfolios', studentId));
            const saved = snapshot.data();
            const previewData = portfolio ?? await aggregatePortfolioData(studentId, manager);
            setEditor({
                initial: portfolioCv(saved?.cvDraft ?? saved?.cv, { ...previewData, ...saved }),
                previewData,
            });
        } catch {
            messageApi.error('Chưa mở được bản nháp CV. Vui lòng thử lại.');
        } finally {
            setOpeningEditor(false);
        }
    };

    const saveDraft = async cv => {
        setPublishing(true);
        try {
            const ref = doc(db, 'student_portfolios', studentId);
            await runTransaction(db, async transaction => {
                const snapshot = await transaction.get(ref);
                const fields = snapshot.exists() ? { cvDraft: cv } : { cvDraft: cv, published: false };
                transaction.set(ref, fields, { merge: true });
            });
            setEditor(null);
            messageApi.success('Đã lưu bản nháp CV.');
        } catch {
            messageApi.error('Chưa lưu được bản nháp. Vui lòng thử lại.');
        } finally {
            setPublishing(false);
        }
    };

    const cvEditor = canEdit && editor && <PortfolioCvEditor initial={editor.initial} busy={publishing}
        onClose={() => !publishing && setEditor(null)} onSave={saveDraft} onPublish={handlePublish}
        renderPreview={cv => <PortfolioDocument data={{ ...editor.previewData, cv }} />} />;

    const handleCopyLink = async () => {
        try {
            const url = new URL(window.location.pathname, window.location.origin);
            await navigator.clipboard.writeText(url.href);
            messageApi.success('Đã sao chép liên kết.');
        } catch {
            messageApi.error('Chưa sao chép được. Bạn có thể lấy liên kết trên thanh địa chỉ.');
        }
    };

    const handleUnpublish = async () => {
        setPublishing(true);
        try {
            await setDoc(doc(db, 'student_portfolios', studentId), { published: false }, { merge: true });
            setPortfolio(null);
            setConfirmUnpublish(false);
            messageApi.success('Đã ngừng chia sẻ hồ sơ.');
        } catch {
            messageApi.error('Chưa ngừng chia sẻ được. Vui lòng thử lại.');
        } finally { setPublishing(false); }
    };

    if (loading || !portfolio) {
        return (
            <div className="pf-root">
                {contextHolder}
                <section className="pf-empty" aria-busy={loading}>
                    <h1>Hồ sơ học tập</h1>
                    {loading ? <Spin tip="Đang tải hồ sơ học tập…"><div className="pf-loading" /></Spin> : <>
                        <ContentEmpty description={canEdit ? 'Hồ sơ chưa được chia sẻ công khai.' : 'Hồ sơ này hiện không khả dụng.'} />
                        {canEdit && <Button type="primary" aria-label="Chỉnh sửa CV" onClick={openEditor} loading={openingEditor}>Chỉnh sửa CV</Button>}
                    </>}
                </section>
                {cvEditor}
            </div>
        );
    }

    const currentProfile = canEdit && (currentUserId === studentId
        ? userData?.firestore : allUsers.find(user => user.key === studentId));
    const avatarUrl = currentProfile ? currentProfile.photoURL : portfolio.photoURL;
    const publishedAt = new Date(portfolio.publishedAt || '');
    const hasPublishedDate = Number.isFinite(publishedAt.getTime());

    return (
        <div className="pf-root">
            {contextHolder}
            {canEdit && <section className="pf-manage pf-no-print" aria-label="Quản lý chia sẻ hồ sơ">
                <div>
                    <strong>Đang chia sẻ công khai</strong>
                    {hasPublishedDate && <small>Cập nhật {dateFormat.format(publishedAt)}</small>}
                </div>
                <div className="pf-manage-buttons">
                    <Button type="primary" aria-label="Chỉnh sửa CV" loading={openingEditor} disabled={publishing} onClick={openEditor}>Chỉnh sửa CV</Button>
                    <Button icon={<SyncOutlined />} loading={publishing && !confirmUnpublish} disabled={publishing && confirmUnpublish}
                        onClick={() => handlePublish()}>Làm mới dữ liệu Campus</Button>
                    <Button danger type="text" disabled={publishing} onClick={() => setConfirmUnpublish(true)}>Ngừng chia sẻ</Button>
                </div>
            </section>}

            <PortfolioDocument data={portfolio} avatarUrl={avatarUrl} onCopy={handleCopyLink} />
            {cvEditor}
            <Modal title="Ngừng chia sẻ hồ sơ?" open={confirmUnpublish} onCancel={() => !publishing && setConfirmUnpublish(false)}
                okText="Ngừng chia sẻ" cancelText="Hủy" okButtonProps={{ danger: true }} confirmLoading={publishing}
                onOk={handleUnpublish}>
                Liên kết công khai sẽ ngừng hoạt động.
            </Modal>
        </div>
    );
}

function PortfolioDocument({ data: portfolio, avatarUrl = portfolio.photoURL, onCopy }) {
    const cv = portfolioCv(portfolio.cv, portfolio);
    const { stats = {}, displayName = 'Học viên', projects = [], techStack = [] } = portfolio;
    const grades = Object.entries(portfolio.gpaByHP || {}).map(([module, score]) => [Number(module), scoreValue(score)])
        .filter(([module, score]) => Number.isSafeInteger(module) && module > 0 && score !== null)
        .sort(([left], [right]) => left - right);
    const projectScores = new Map();
    for (const project of projects) {
        const module = Number(project.hocPhan);
        const score = scoreValue(project.score);
        if (!Number.isSafeInteger(module) || module < 1 || score === null) continue;
        const scores = projectScores.get(module) || [];
        scores.push(score);
        projectScores.set(module, scores);
    }
    const projectGrades = [...projectScores].sort(([left], [right]) => left - right)
        .map(([module, scores]) => [module, scores.reduce((sum, score) => sum + score, 0) / scores.length]);
    const rankedProject = projects.reduce((best, project) => {
        const score = scoreValue(project.score);
        return score !== null && (!best || score > scoreValue(best.score)) ? project : best;
    }, null);
    const featuredProject = rankedProject || projects[projects.length - 1];
    const otherProjects = projects.filter(project => project !== featuredProject);
    const average = scoreValue(stats.avgScore);
    const publishedAt = new Date(portfolio.publishedAt || '');
    const hasPublishedDate = Number.isFinite(publishedAt.getTime());
    const sections = cv.sections.filter(section => !section.hidden
        && (section.id !== 'technologies' || techStack.length > 0)
        && (cvSectionLabels[section.id] || (section.title?.trim() && section.body?.trim())));
    const showProjects = sections.some(section => section.id === 'projects');
    const statsToShow = [
        [projects.length, 'Đồ án trong hồ sơ'],
        [average === null ? '—' : scoreFormat.format(average), 'Điểm trung bình đồ án'],
        [grades.length, 'Học phần có điểm'],
    ].filter((_, index) => {
        const id = index === 2 ? 'results' : 'projects';
        return sections.some(section => section.id === id);
    });

    return (
        <article className="pf-root pf-cv-document">
            <header className="pf-hero">
                <div className="pf-hero-top">
                    <span className="pf-eyebrow">Hồ sơ học tập</span>
                    {onCopy && <div className="pf-actions pf-no-print">
                        <button type="button" onClick={onCopy}><CopyOutlined aria-hidden="true" /> Sao chép liên kết</button>
                        <button type="button" onClick={() => window.print()}><PrinterOutlined aria-hidden="true" /> In / Lưu PDF</button>
                    </div>}
                </div>
                <div className="pf-person">
                    <div className="pf-portrait">
                        <Avatar src={avatarUrl} alt="" size="large">{displayName.trim().slice(0, 1).toUpperCase() || '?'}</Avatar>
                    </div>
                    <div>
                        <p className="pf-affiliation">Học viên Coder’s Den Campus</p>
                        <h1>{displayName}</h1>
                        {cv.headline && <p className="pf-cv-headline">{cv.headline}</p>}
                        {cv.bio && <p className="pf-bio">{cv.bio}</p>}
                        {(externalUrl(cv.githubUrl) || externalUrl(cv.linkedinUrl)) && <div className="pf-social">
                            <ExternalLink url={cv.githubUrl} icon={<GithubOutlined aria-hidden="true" />}>GitHub</ExternalLink>
                            <ExternalLink url={cv.linkedinUrl} icon={<LinkedinFilled aria-hidden="true" />}>LinkedIn</ExternalLink>
                        </div>}
                    </div>
                </div>
                {statsToShow.length > 0 && <dl className="pf-stats">
                    {statsToShow.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                </dl>}
            </header>
            {portfolio.awards?.length>0 && <section style={{padding:24}}><h2>Chứng chỉ Coder’s Den</h2>{portfolio.awards.map(a=><p key={a.code}><a href={'/p/cert/'+encodeURIComponent(a.code)}>{a.name} · {a.code}</a></p>)}</section>}

            {onCopy && sections.length > 0 && <nav className="pf-nav pf-no-print" aria-label="Trong CV">
                {sections.map(section => <a key={section.id} href={`#portfolio-${section.id}`}>
                    {cvSectionLabels[section.id] || section.title} <ArrowRightOutlined aria-hidden="true" />
                </a>)}
            </nav>}
            <div className="pf-cv-sections">
                {sections.map(section => {
                    if (section.id === 'projects') return <section key={section.id} id="portfolio-projects" className="pf-projects">
                        <h2>Đồ án</h2>
                        {featuredProject ? <>
                            <ProjectCard project={featuredProject} featured />
                            {otherProjects.map((project, index) => <ProjectCard key={index} project={project} />)}
                        </> : <div className="pf-panel"><p className="pf-muted">Chưa có đồ án được công bố trên hồ sơ.</p></div>}
                    </section>;
                    if (section.id === 'results') return <AcademicPerformance key={section.id} grades={grades}
                        projectGrades={showProjects ? projectGrades : []} />;
                    if (section.id === 'technologies') return <section key={section.id} className="pf-panel" id="portfolio-technologies">
                        <h2>{cvSectionLabels.technologies}</h2>
                        <ul className="pf-technologies">
                            {techStack.map(tech => <li key={tech}><CodeOutlined aria-hidden="true" /> {tech}</li>)}
                        </ul>
                    </section>;
                    return <section key={section.id} className="pf-panel pf-cv-custom" id={`portfolio-${section.id}`}>
                        <h2>{section.title}</h2><p>{section.body}</p>
                    </section>;
                })}
            </div>
 
            <footer className="pf-footer">
                <BrandLogo />
                {hasPublishedDate && <time dateTime={publishedAt.toISOString()}>Cập nhật {dateFormat.format(publishedAt)}</time>}
            </footer>

        </article>
    );
}

export default PortfolioPage;
