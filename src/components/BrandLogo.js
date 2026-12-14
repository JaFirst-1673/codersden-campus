import React from 'react';

const assets = {
  horizontal: { file: 'logo-horizontal.png', width: 660, height: 220 },
  stacked: { file: 'logo-stacked.png', width: 528, height: 660 },
  symbol: { file: 'logo-symbol-144.png', width: 144, height: 144 },
};

export default function BrandLogo({ variant = 'horizontal', decorative = false }) {
  const { file, width, height } = assets[variant];

  return (
    <img className={`cd-brand-logo cd-brand-logo--${variant}`}
      src={`${process.env.PUBLIC_URL}/brand/${file}`}
      width={width} height={height} alt={decorative ? '' : 'Coder’s Den'} />
  );
}

export function ComponentBrand() {
  const { file, width, height } = assets.symbol;

  return (
    <picture className="cd-component-brand">
      <source media="(max-width: 767px)" srcSet={`${process.env.PUBLIC_URL}/brand/${file}`} width={width} height={height} />
      <BrandLogo />
    </picture>
  );
}
