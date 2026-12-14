import React from 'react';
import { Link, Outlet } from 'react-router-dom';
import BrandLogo from '../components/BrandLogo';
import ContentArt from '../components/common/ContentArt';
import { adminPages } from './adminNavigation';
import { ArrowRightOutlined } from '@ant-design/icons';
import '../styles/pageFrame.css';
import '../styles/pageContent.css';

export default function PageFrame({ title, artwork, icon, children, variant = 'workspace', adminPage, learnerPage, showHeading = true }) {
  const compactHeading = adminPage?.compactHeading;
  const description = !compactHeading && (adminPage?.description || learnerPage?.description);
  const related = adminPage
    ? adminPage.related.map(link => typeof link === 'string' ? { path: link, label: adminPages[link].label } : link)
    : learnerPage?.related;
  const pageClass = adminPage ? ' cd-admin-frame' : learnerPage ? ' cd-learner-frame' : '';
  return (
    <section className={`cd-frame cd-frame--${variant}${pageClass}`} aria-label={title}>
      {showHeading && <header className={compactHeading ? "cd-frame-heading cd-frame-heading--compact" : "cd-frame-heading"}>
        <span className="cd-frame-icon" aria-hidden="true">
          {artwork ? <ContentArt name={artwork} /> : icon || <BrandLogo variant="symbol" decorative />}
        </span>
        {description ? (
          <div className="cd-frame-copy">
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
        ) : <h1>{title}</h1>}
        {!!related?.length && (
          <nav className="cd-frame-related" aria-label="Trang liên quan">
            {related.map(({ path, label }) => (
              <Link key={path} to={path}>{label} <ArrowRightOutlined aria-hidden="true" /></Link>
            ))}
          </nav>
        )}
      </header>}
      <div className="cd-frame-content">{children ?? <Outlet />}</div>
    </section>
  );
}

export function StandalonePage({ title, artwork, children, variant = 'standalone', showHomeLink = true, showHeading = true }) {
  return (
    <main className="cd-standalone">
      <div className="cd-standalone-bar">
        <div>
          {showHomeLink ? <a href="/" aria-label="Trang chủ Coder’s Den"><BrandLogo decorative /></a> : <BrandLogo />}
        </div>
      </div>
      <PageFrame title={title} artwork={artwork} variant={variant} showHeading={showHeading}>{children}</PageFrame>
    </main>
  );
}
