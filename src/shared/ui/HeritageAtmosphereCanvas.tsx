import { useEffect, useRef } from 'react';

export type HeritageAtmosphereVariant =
  'home' | 'clan-parchment' | 'clan-crimson' | 'clan-heritage' | 'clan-garden';

interface Cloud {
  x: number;
  yRatio: number;
  scale: number;
  speed: number;
  layer: 0 | 1 | 2;
  alpha: number;
  seed: number;
}

interface Bird {
  x: number;
  yRatio: number;
  size: number;
  speed: number;
  flapSpeed: number;
  phase: number;
  bobAmp: number;
  alpha: number;
}

interface Petal {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  swayAmp: number;
  swaySpeed: number;
  spin: number;
  spinSpeed: number;
  phase: number;
  hue: 'pink' | 'blush' | 'gold';
}

interface Mote {
  xRatio: number;
  yRatio: number;
  radius: number;
  driftX: number;
  driftY: number;
  phase: number;
  twinkleSpeed: number;
  alpha: number;
}

interface Palette {
  cloudCore: [number, number, number];
  cloudMid: [number, number, number];
  cloudShade: [number, number, number];
  birdColor: [number, number, number];
  moteColor: [number, number, number];
  drawScenery: boolean;
  drawBirds: boolean;
  drawPetals: boolean;
  cloudOpacityBoost: number;
}

interface CloudSprites {
  puff: HTMLCanvasElement;
  shade: HTMLCanvasElement;
}

const PALETTES: Record<HeritageAtmosphereVariant, Palette> = {
  home: {
    cloudCore: [255, 255, 255],
    cloudMid: [253, 250, 244],
    cloudShade: [208, 194, 168],
    birdColor: [42, 62, 52],
    moteColor: [198, 146, 46],
    drawScenery: true,
    drawBirds: true,
    drawPetals: true,
    cloudOpacityBoost: 1,
  },
  'clan-parchment': {
    cloudCore: [255, 254, 250],
    cloudMid: [255, 248, 232],
    cloudShade: [204, 174, 122],
    birdColor: [122, 42, 32],
    moteColor: [217, 164, 65],
    drawScenery: false,
    drawBirds: true,
    drawPetals: true,
    cloudOpacityBoost: 0.92,
  },
  'clan-crimson': {
    cloudCore: [255, 241, 208],
    cloudMid: [244, 213, 141],
    cloudShade: [148, 36, 32],
    birdColor: [244, 213, 141],
    moteColor: [248, 218, 144],
    drawScenery: false,
    drawBirds: false,
    drawPetals: false,
    cloudOpacityBoost: 0.34,
  },
  'clan-heritage': {
    cloudCore: [248, 244, 232],
    cloudMid: [220, 234, 224],
    cloudShade: [12, 68, 48],
    birdColor: [244, 213, 141],
    moteColor: [232, 190, 102],
    drawScenery: false,
    drawBirds: false,
    drawPetals: false,
    cloudOpacityBoost: 0.3,
  },
  'clan-garden': {
    cloudCore: [255, 255, 255],
    cloudMid: [242, 250, 244],
    cloudShade: [174, 204, 184],
    birdColor: [44, 92, 68],
    moteColor: [198, 146, 46],
    drawScenery: false,
    drawBirds: true,
    drawPetals: true,
    cloudOpacityBoost: 0.82,
  },
};

const PUFF_OFFSETS: readonly (readonly [number, number, number, number])[] = [
  [-0.95, 0.14, 0.72, 0.44],
  [-0.48, -0.08, 0.88, 0.56],
  [0.02, -0.22, 1.04, 0.64],
  [0.54, -0.06, 0.86, 0.54],
  [1.02, 0.15, 0.7, 0.42],
  [0.0, 0.18, 1.28, 0.46],
  [-0.32, 0.16, 0.92, 0.42],
  [0.38, 0.16, 0.9, 0.4],
];

/** Pre-render reusable radial cloud stamps once per palette for ultra-light GPU drawImage calls. */
function buildCloudSprites(palette: Palette): CloudSprites | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const half = size / 2;
  const [cr, cg, cb] = palette.cloudCore;
  const [mr, mg, mb] = palette.cloudMid;
  const [sr, sg, sb] = palette.cloudShade;

  const puff = document.createElement('canvas');
  puff.width = size;
  puff.height = size;
  const pCtx = puff.getContext('2d');
  if (!pCtx) return null;
  const puffGrad = pCtx.createRadialGradient(half, half * 0.85, half * 0.08, half, half, half);
  puffGrad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.9)`);
  puffGrad.addColorStop(0.52, `rgba(${mr}, ${mg}, ${mb}, 0.52)`);
  puffGrad.addColorStop(1, `rgba(${mr}, ${mg}, ${mb}, 0)`);
  pCtx.fillStyle = puffGrad;
  pCtx.fillRect(0, 0, size, size);

  const shade = document.createElement('canvas');
  shade.width = size;
  shade.height = size;
  const sCtx = shade.getContext('2d');
  if (!sCtx) return null;
  const shadeGrad = sCtx.createRadialGradient(half, half, half * 0.08, half, half, half);
  shadeGrad.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, 0.28)`);
  shadeGrad.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
  sCtx.fillStyle = shadeGrad;
  sCtx.fillRect(0, 0, size, size);

  return { puff, shade };
}

function createClouds(width: number, compact: boolean): Cloud[] {
  const span = Math.max(width, 960);
  const specs: Array<{
    ratioX: number;
    yRatio: number;
    scale: number;
    speed: number;
    layer: 0 | 1 | 2;
    alpha: number;
    seed: number;
  }> = compact
    ? [
        { ratioX: 0.08, yRatio: 0.22, scale: 88, speed: 12, layer: 0, alpha: 0.52, seed: 1 },
        { ratioX: 0.54, yRatio: 0.18, scale: 104, speed: 14, layer: 0, alpha: 0.48, seed: 2 },
        { ratioX: 0.92, yRatio: 0.28, scale: 96, speed: 11, layer: 0, alpha: 0.44, seed: 3 },
        { ratioX: 0.24, yRatio: 0.68, scale: 124, speed: 20, layer: 1, alpha: 0.66, seed: 4 },
        { ratioX: 0.76, yRatio: 0.74, scale: 132, speed: 22, layer: 1, alpha: 0.62, seed: 5 },
        { ratioX: 0.46, yRatio: 0.88, scale: 148, speed: 27, layer: 2, alpha: 0.72, seed: 6 },
      ]
    : [
        // High sky translucent white clouds
        { ratioX: 0.05, yRatio: 0.12, scale: 126, speed: 10, layer: 0, alpha: 0.65, seed: 1 },
        { ratioX: 0.38, yRatio: 0.09, scale: 148, speed: 12, layer: 0, alpha: 0.6, seed: 2 },
        { ratioX: 0.72, yRatio: 0.15, scale: 134, speed: 11, layer: 0, alpha: 0.64, seed: 3 },
        { ratioX: 1.04, yRatio: 0.11, scale: 116, speed: 9.5, layer: 0, alpha: 0.56, seed: 4 },
        // Mid-horizon drifting watercolor cloud banks
        { ratioX: 0.14, yRatio: 0.44, scale: 162, speed: 18, layer: 1, alpha: 0.76, seed: 5 },
        { ratioX: 0.48, yRatio: 0.36, scale: 176, speed: 21, layer: 1, alpha: 0.72, seed: 6 },
        { ratioX: 0.84, yRatio: 0.48, scale: 168, speed: 19, layer: 1, alpha: 0.78, seed: 7 },
        { ratioX: 1.12, yRatio: 0.39, scale: 152, speed: 17, layer: 1, alpha: 0.68, seed: 8 },
        // Foreground silky rolling mist ribbons along the mountain base & bottom edge
        { ratioX: -0.02, yRatio: 0.78, scale: 204, speed: 26, layer: 2, alpha: 0.88, seed: 9 },
        { ratioX: 0.31, yRatio: 0.84, scale: 232, speed: 30, layer: 2, alpha: 0.92, seed: 10 },
        { ratioX: 0.65, yRatio: 0.8, scale: 218, speed: 28, layer: 2, alpha: 0.88, seed: 11 },
        { ratioX: 0.96, yRatio: 0.86, scale: 204, speed: 25, layer: 2, alpha: 0.86, seed: 12 },
      ];
  return specs.map((spec) => ({
    x: spec.ratioX * span,
    yRatio: spec.yRatio,
    scale: spec.scale,
    speed: spec.speed,
    layer: spec.layer,
    alpha: spec.alpha,
    seed: spec.seed,
  }));
}

function createBirds(width: number, compact: boolean): Bird[] {
  const span = Math.max(width, 960);
  const count = compact ? 5 : 8;
  return Array.from({ length: count }, (_, index) => ({
    x: ((0.38 + index * 0.068 + (index % 2) * 0.024) % 1.15) * span,
    yRatio: (compact ? 0.16 : 0.1) + (index % 4) * (compact ? 0.06 : 0.042),
    size: (compact ? 6.5 : 8.5) - (index % 3) * 1.4,
    speed: 19 + (index % 4) * 3.8,
    flapSpeed: 3.1 + (index % 3) * 0.55,
    phase: index * 1.25,
    bobAmp: 3.5 + (index % 3) * 2,
    alpha: 0.26 + (index % 3) * 0.08,
  }));
}

function createPetals(width: number, height: number, compact: boolean): Petal[] {
  const count = compact ? 8 : 14;
  const hues: readonly Petal['hue'][] = ['pink', 'blush', 'pink', 'gold'];
  return Array.from({ length: count }, (_, index) => ({
    x: ((index * 137) % Math.max(width, 800)) + (index % 3) * 18,
    y: (index * 89) % Math.max(height, 220),
    size: 4.2 + (index % 4) * 1.35,
    vx: 15 + (index % 4) * 4.5,
    vy: 9 + (index % 3) * 3.5,
    swayAmp: 12 + (index % 4) * 5,
    swaySpeed: 0.9 + (index % 3) * 0.35,
    spin: index * 0.85,
    spinSpeed: 1.1 + (index % 4) * 0.35,
    phase: index * 1.1,
    hue: hues[index % hues.length]!,
  }));
}

function createMotes(compact: boolean): Mote[] {
  const count = compact ? 12 : 18;
  return Array.from({ length: count }, (_, index) => ({
    xRatio: (index * 0.061 + 0.04) % 0.96,
    yRatio: (index * 0.093 + 0.08) % 0.86,
    radius: 1.5 + (index % 3) * 0.8,
    driftX: 3.5 + (index % 4) * 1.6,
    driftY: -(2.5 + (index % 3) * 1.4),
    phase: index * 1.4,
    twinkleSpeed: 1.4 + (index % 4) * 0.45,
    alpha: 0.28 + (index % 3) * 0.14,
  }));
}

function drawInkMountains(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  px: number,
  py: number,
) {
  ctx.save();
  const farGrad = ctx.createLinearGradient(0, height * 0.34, 0, height * 0.92);
  farGrad.addColorStop(0, 'rgba(116, 136, 124, 0.16)');
  farGrad.addColorStop(0.55, 'rgba(142, 158, 146, 0.08)');
  farGrad.addColorStop(1, 'rgba(245, 240, 230, 0)');
  ctx.fillStyle = farGrad;
  ctx.beginPath();
  ctx.moveTo(-40 + px * 0.2, height);
  ctx.lineTo(-40 + px * 0.2, height * 0.72 + py * 0.15);
  ctx.bezierCurveTo(
    width * 0.12 + px * 0.2,
    height * 0.52 + py * 0.15,
    width * 0.24 + px * 0.2,
    height * 0.66 + py * 0.15,
    width * 0.38 + px * 0.2,
    height * 0.62 + py * 0.15,
  );
  ctx.bezierCurveTo(
    width * 0.56 + px * 0.2,
    height * 0.56 + py * 0.15,
    width * 0.74 + px * 0.2,
    height * 0.34 + py * 0.15,
    width * 0.88 + px * 0.2,
    height * 0.42 + py * 0.15,
  );
  ctx.bezierCurveTo(
    width * 0.95 + px * 0.2,
    height * 0.46 + py * 0.15,
    width * 1.02 + px * 0.2,
    height * 0.38 + py * 0.15,
    width + 40 + px * 0.2,
    height * 0.48 + py * 0.15,
  );
  ctx.lineTo(width + 40, height);
  ctx.closePath();
  ctx.fill();

  const midGrad = ctx.createLinearGradient(0, height * 0.48, 0, height * 0.96);
  midGrad.addColorStop(0, 'rgba(68, 98, 84, 0.14)');
  midGrad.addColorStop(0.6, 'rgba(110, 132, 120, 0.06)');
  midGrad.addColorStop(1, 'rgba(245, 240, 230, 0)');
  ctx.fillStyle = midGrad;
  ctx.beginPath();
  ctx.moveTo(-40 + px * 0.45, height);
  ctx.lineTo(-40 + px * 0.45, height * 0.8 + py * 0.25);
  ctx.bezierCurveTo(
    width * 0.1 + px * 0.45,
    height * 0.66 + py * 0.25,
    width * 0.2 + px * 0.45,
    height * 0.76 + py * 0.25,
    width * 0.34 + px * 0.45,
    height * 0.79 + py * 0.25,
  );
  ctx.bezierCurveTo(
    width * 0.55 + px * 0.45,
    height * 0.83 + py * 0.25,
    width * 0.76 + px * 0.45,
    height * 0.56 + py * 0.25,
    width * 0.93 + px * 0.45,
    height * 0.62 + py * 0.25,
  );
  ctx.lineTo(width + 40 + px * 0.45, height * 0.69 + py * 0.25);
  ctx.lineTo(width + 40, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBlossomSprig(ctx: CanvasRenderingContext2D, height: number, time: number) {
  const sway = Math.sin(time * 0.75) * 4;
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.strokeStyle = 'rgba(104, 72, 56, 0.62)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, height * 0.24);
  ctx.bezierCurveTo(
    42,
    height * 0.27 + sway * 0.3,
    84,
    height * 0.35 + sway * 0.6,
    128,
    height * 0.42 + sway,
  );
  ctx.stroke();

  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(46, height * 0.29 + sway * 0.35);
  ctx.quadraticCurveTo(82, height * 0.26 + sway * 0.5, 108, height * 0.22 + sway * 0.7);
  ctx.stroke();

  const blossoms: readonly (readonly [number, number, number])[] = [
    [26, height * 0.26, 7.5],
    [54, height * 0.3, 9],
    [76, height * 0.27, 6.5],
    [102, height * 0.23, 7],
    [88, height * 0.35, 8.5],
    [116, height * 0.4, 7],
    [66, height * 0.34, 6],
  ];
  for (const [bx, by, r] of blossoms) {
    const cy = by + sway * 0.6;
    ctx.fillStyle = 'rgba(222, 128, 120, 0.58)';
    ctx.beginPath();
    ctx.arc(bx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 240, 232, 0.85)';
    ctx.beginPath();
    ctx.arc(bx, cy, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCloud(
  ctx: CanvasRenderingContext2D,
  cloud: Cloud,
  height: number,
  palette: Palette,
  sprites: CloudSprites,
  px: number,
  py: number,
  time: number,
) {
  const depthFactor = cloud.layer === 0 ? 0.25 : cloud.layer === 1 ? 0.55 : 0.9;
  const cx = cloud.x + px * depthFactor;
  const cy =
    cloud.yRatio * height + Math.sin(time * 0.45 + cloud.seed) * 4 + py * depthFactor * 0.4;
  const s = cloud.scale;
  const alpha = Math.min(0.95, cloud.alpha * palette.cloudOpacityBoost);

  ctx.save();
  ctx.globalAlpha = alpha;

  // Soft warm underside shadow for realistic floating cloud depth
  const shadeW = s * 2.96;
  const shadeH = s * 0.94;
  ctx.drawImage(sprites.shade, cx - shadeW / 2, cy + s * 0.18 - shadeH / 2, shadeW, shadeH);

  // Layered luminous white watercolor puffs
  for (const [ox, oy, rx, ry] of PUFF_OFFSETS) {
    const w = rx * s * 2;
    const h = ry * s * 2;
    ctx.drawImage(sprites.puff, cx + ox * s - w / 2, cy + oy * s - h / 2, w, h);
  }
  ctx.restore();
}

function drawBird(
  ctx: CanvasRenderingContext2D,
  bird: Bird,
  height: number,
  palette: Palette,
  time: number,
) {
  const [r, g, b] = palette.birdColor;
  const y = bird.yRatio * height + Math.sin(time * 0.9 + bird.phase) * bird.bobAmp;
  const flap = Math.sin(time * bird.flapSpeed + bird.phase) * bird.size * 0.52;
  const span = bird.size;

  ctx.save();
  ctx.translate(bird.x, y);
  ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${bird.alpha.toFixed(3)})`;
  ctx.lineWidth = Math.max(1.15, span * 0.17);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-span, -flap * 0.35);
  ctx.quadraticCurveTo(-span * 0.45, -span * 0.55 - flap, 0, 0);
  ctx.quadraticCurveTo(span * 0.45, -span * 0.55 - flap, span, -flap * 0.35);
  ctx.stroke();
  ctx.restore();
}

function drawPetal(ctx: CanvasRenderingContext2D, petal: Petal, time: number) {
  const swayX = Math.sin(time * petal.swaySpeed + petal.phase) * petal.swayAmp;
  const flutter = 0.32 + 0.68 * Math.abs(Math.cos(petal.spin + time * petal.spinSpeed));
  const angle = Math.sin(time * 0.8 + petal.phase) * 0.8 + petal.phase;

  ctx.save();
  ctx.translate(petal.x + swayX, petal.y);
  ctx.rotate(angle);
  ctx.scale(1, flutter);
  ctx.fillStyle =
    petal.hue === 'pink'
      ? 'rgba(222, 130, 122, 0.58)'
      : petal.hue === 'blush'
        ? 'rgba(240, 178, 168, 0.62)'
        : 'rgba(218, 168, 76, 0.44)';
  ctx.beginPath();
  ctx.ellipse(0, 0, petal.size, petal.size * 0.54, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMote(
  ctx: CanvasRenderingContext2D,
  mote: Mote,
  width: number,
  height: number,
  palette: Palette,
  time: number,
) {
  const [r, g, b] = palette.moteColor;
  const x = (mote.xRatio * width + time * mote.driftX) % width;
  const rawY = (mote.yRatio * height + time * mote.driftY) % height;
  const y = rawY < 0 ? rawY + height : rawY;
  const glow = 0.45 + 0.55 * Math.sin(time * mote.twinkleSpeed + mote.phase);

  ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(mote.alpha * glow).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(x, y, mote.radius * 1.4, 0, Math.PI * 2);
  ctx.fill();
}

export function HeritageAtmosphereCanvas({
  variant = 'home',
  className = 'heritage-atmosphere-canvas',
}: {
  variant?: HeritageAtmosphereVariant;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = PALETTES[variant];
    const sprites = buildCloudSprites(palette);
    if (!sprites) return;
    const compact = variant !== 'home';
    const media =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let reduced = media?.matches ?? false;
    let inView = true;
    let tabVisible = typeof document === 'undefined' || !document.hidden;
    let frameId = 0;
    let resizeFrameId = 0;
    let width = 0;
    let height = 0;
    let lastTimestamp = 0;
    let elapsed = 0;
    let targetPx = 0;
    let targetPy = 0;
    let px = 0;
    let py = 0;

    let clouds: Cloud[] = [];
    let birds: Bird[] = [];
    let petals: Petal[] = [];
    const motes = createMotes(compact);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const nextWidth = Math.max(1, Math.round(rect.width));
      const nextHeight = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (nextWidth === width && nextHeight === height) return;
      width = nextWidth;
      height = nextHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      clouds = createClouds(width, compact);
      birds = createBirds(width, compact);
      petals = createPetals(width, height, compact);
    };

    const renderFrame = (dt: number) => {
      if (width <= 1 || height <= 1) return;
      elapsed += dt;
      px += (targetPx - px) * Math.min(1, dt * 3.5);
      py += (targetPy - py) * Math.min(1, dt * 3.5);

      ctx.clearRect(0, 0, width, height);

      if (palette.drawScenery) {
        drawInkMountains(ctx, width, height, px, py);
        if (width >= 1120) drawBlossomSprig(ctx, height, elapsed);
      }

      // Layer 0 & 1 clouds behind birds
      for (const cloud of clouds) {
        if (dt > 0) {
          cloud.x += cloud.speed * dt;
          const wrapPad = cloud.scale * 1.9;
          if (cloud.x > width + wrapPad) cloud.x = -wrapPad;
        }
        if (cloud.layer !== 2) drawCloud(ctx, cloud, height, palette, sprites, px, py, elapsed);
      }

      // Gliding ink birds across upper sky
      if (palette.drawBirds) {
        for (const bird of birds) {
          if (dt > 0) {
            bird.x -= bird.speed * dt;
            if (bird.x < -30) bird.x = width + 30;
          }
          drawBird(ctx, bird, height, palette, elapsed);
        }
      }

      // Golden sunlit motes
      for (const mote of motes) {
        drawMote(ctx, mote, width, height, palette, elapsed);
      }

      // Foreground silky white mist clouds
      for (const cloud of clouds) {
        if (cloud.layer === 2) drawCloud(ctx, cloud, height, palette, sprites, px, py, elapsed);
      }

      // Soft drifting peach blossom petals
      if (palette.drawPetals) {
        for (const petal of petals) {
          if (dt > 0) {
            petal.x += petal.vx * dt;
            petal.y += petal.vy * dt;
            if (petal.x > width + 36) petal.x = -24;
            if (petal.y > height + 24) {
              petal.y = -18;
              petal.x = ((petal.x + width * 0.37) % width) - 12;
            }
          }
          drawPetal(ctx, petal, elapsed);
        }
      }

      // Seamless bottom fade into page canvas on HomePage
      if (variant === 'home') {
        const bottomFade = ctx.createLinearGradient(0, height * 0.84, 0, height);
        bottomFade.addColorStop(0, 'rgba(245, 240, 230, 0)');
        bottomFade.addColorStop(1, 'rgba(245, 240, 230, 0.96)');
        ctx.fillStyle = bottomFade;
        ctx.fillRect(0, height * 0.84, width, height * 0.16);
      }
    };

    const stopLoop = () => {
      if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
      lastTimestamp = 0;
    };

    const tick = (timestamp: number) => {
      const dt = lastTimestamp ? Math.min(0.05, (timestamp - lastTimestamp) / 1000) : 0.016;
      lastTimestamp = timestamp;
      renderFrame(dt);
      frameId = requestAnimationFrame(tick);
    };

    const syncPlayback = () => {
      if (reduced || !inView || !tabVisible) {
        stopLoop();
        renderFrame(0);
        return;
      }
      if (!frameId) {
        lastTimestamp = 0;
        frameId = requestAnimationFrame(tick);
      }
    };

    // Defer initial & resize canvas buffer writes into rAF so layout queries stay stall-free.
    const scheduleResize = () => {
      if (resizeFrameId) return;
      resizeFrameId = requestAnimationFrame(() => {
        resizeFrameId = 0;
        resize();
        syncPlayback();
      });
    };

    scheduleResize();

    const onMotionChange = (event: MediaQueryListEvent) => {
      reduced = event.matches;
      syncPlayback();
    };
    const onVisibility = () => {
      tabVisible = !document.hidden;
      syncPlayback();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (reduced || event.pointerType !== 'mouse' || width <= 0 || height <= 0) return;
      const nx = event.clientX / window.innerWidth - 0.5;
      const ny = event.clientY / window.innerHeight - 0.5;
      targetPx = -nx * 18;
      targetPy = -ny * 10;
    };

    media?.addEventListener?.('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(scheduleResize);
      ro.observe(canvas);
    }

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(
        (entries) => {
          inView = entries.some((entry) => entry.isIntersecting);
          syncPlayback();
        },
        { threshold: 0.01 },
      );
      io.observe(canvas);
    }

    return () => {
      stopLoop();
      if (resizeFrameId) cancelAnimationFrame(resizeFrameId);
      media?.removeEventListener?.('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      ro?.disconnect();
      io?.disconnect();
    };
  }, [variant]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
