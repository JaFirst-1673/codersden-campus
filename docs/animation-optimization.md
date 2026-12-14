# Animation optimization

The moving aurora and orb backgrounds retain their timing, direction, color and
motion keyframes. Their static blur is baked into small PNG textures using
`scripts/generate-aurora-textures.py`. This avoids live CSS blur on these layers;
it does not remove the backdrop blur used by glass cards. The textures approximate
the browser's Gaussian blur and still need visual review on target devices.

Progress and PCAP shimmer sweeps use transforms instead of animating `left`, which
avoids layout on every frame. Infinite CSS animations pause outside the viewport
(with an 80px preload margin), and all CSS animations pause in hidden tabs.
One IntersectionObserver tracks looping targets; no per-frame JavaScript loop is
introduced. Removed targets and hot reload listeners are cleaned up.

## Checks

- `node scripts/check-animation-visibility.cjs`: observer registration, pause/resume,
  hidden-tab handling, removed-target cleanup and disposal.
- `npx --no-install eslint src --quiet`: all source lint errors.
- `GENERATE_SOURCEMAP=false npm run build`: full optimized production build without
  debug source maps.

## Measuring the requested 80% reduction

No 80% CPU reduction is claimed. A headless Chrome attempt on this host failed
with `CVDisplayLinkCreateWithCGDisplay` errors and yielded no usable measurement.
Measure on a representative student device using the same production build,
page, account, viewport, browser and data, with other builds stopped. Record at
least three 30-second runs of visible idle animation and scrolling, then compare
median CPU, dropped frames and rendering time against the previous version.
Also check a hidden tab and offscreen cards: their animations should pause and
resume without resetting. Compare glow appearance, pointer interaction, menus,
modals and mobile scrolling. Lower texture resolution is not a CPU benchmark.
