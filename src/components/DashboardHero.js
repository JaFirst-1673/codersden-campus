import React from 'react';
import '../styles/dashboardHero.css';

const artwork = `${process.env.PUBLIC_URL}/brand/artwork`;

export default function DashboardHero() {
  return (
    <section className="dashboard-brand-hero" aria-labelledby="dashboard-brand-title">
      <div className="dashboard-brand-copy">
        <h1 id="dashboard-brand-title" lang="en">Learn · Build · <span>Innovate</span></h1>
        <p>Học lập trình · Thực hành · Kiến tạo sản phẩm</p>
      </div>
      <picture className="dashboard-brand-art">
        <source media="(max-width: 575px)" srcSet={`${artwork}/mascot-420.png`} width="420" height="420" />
        <img src={`${artwork}/hero-mascot-no-text.jpg`} width="1672" height="941" alt="" />
      </picture>
    </section>
  );
}
