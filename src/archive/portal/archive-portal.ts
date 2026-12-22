import { allowMotion } from '../options/archive-motion.ts';
import { groundViewPitch, projectIcon, type ArchiveCamera } from '../archive-camera.ts';

const particleCount = 12;
const turn = Math.PI * 2;
const spriteHeight = 36;
const floorY = spriteHeight / 2;
const wellDepth = 0.56;
const spriteWidth = 64;
const defaultParticleRise = 62;

export const portalArtwork = `<svg class="graph-portal-art" viewBox="0 0 ${spriteWidth} ${spriteHeight}" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient class="graph-portal-depth" r="62%">
      <stop offset="0" style="stop-color: color-mix(in srgb, var(--archive-void) 28%, black)"/>
      <stop offset="0.62" style="stop-color: var(--archive-surface)"/>
      <stop offset="1" stop-color="currentColor" stop-opacity="0.18"/>
    </radialGradient>
    <linearGradient class="graph-portal-light" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0" stop-color="currentColor" stop-opacity="0.62"/>
      <stop offset="0.55" stop-color="currentColor" stop-opacity="0.8"/>
      <stop offset="1" stop-color="currentColor"/>
    </linearGradient>
    <clipPath class="graph-portal-aperture"><path/></clipPath>
  </defs>
  <path class="graph-portal-well"/>
  <g class="graph-portal-flow">
    <path class="graph-portal-strands"/>
  </g>
  <path class="graph-portal-rim"/>
  <g class="graph-portal-debris">${'<circle></circle>'.repeat(particleCount)}</g>
</svg>`;

let nextPortalId = 0;

type PortalVertex = { x: number; y: number; depth: number };
type PortalView = { pitch: number; heading: number };

function projectVertex(angle: number, radius: number, drop: number, sinPitch: number, cosPitch: number): PortalVertex {
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  // Project the vertical drop along the same view axes as the rim.
  const depth = z * cosPitch - drop * sinPitch;
  const perspective = 23 * 4.8 / (4.8 - depth);
  return {
    x: 32 + x * perspective,
    y: floorY + (z * sinPitch + drop * cosPitch) * perspective,
    depth: z,
  };
}

export function portalThroatFraction(pitch: number) {
  return projectVertex(0, 0, wellDepth, Math.sin(pitch), Math.cos(pitch)).y / spriteHeight;
}

function funnelRadius(level: number) {
  return 1.105 * (1 - level) ** 1.4;
}

function pathPoint(vertex: PortalVertex) {
  return `${vertex.x.toFixed(1)} ${vertex.y.toFixed(1)}`;
}

export function projectPortal(view: PortalView, elapsed: number, particleRise = defaultParticleRise) {
  const sinPitch = Math.sin(view.pitch);
  const cosPitch = Math.cos(view.pitch);
  const project = (angle: number, radius: number, level: number) =>
    projectVertex(angle - view.heading, radius, level * wellDepth, sinPitch, cosPitch);
  const phase = elapsed * 1.55;
  const rim = Array.from({ length: 65 }, (_, i) => project(view.heading + i / 64 * turn, funnelRadius(0), 0));
  const well = `M${rim.map(pathPoint).join('L')}Z`;
  let strands = '';
  for (const offset of [0, Math.PI]) {
    const winding = Array.from({ length: 109 }, (_, i) => {
      const level = i / 108;
      return project(phase + offset - level * turn * 2.65, funnelRadius(level) * 0.94, level);
    });
    strands += `M${winding.map(pathPoint).join('L')}`;
  }
  const particles = Array.from({ length: particleCount }, (_, index) => {
    const life = (elapsed * 0.46 + index / particleCount) % 1;
    const entry = Math.min(1, life / 0.34);
    const approach = entry * entry * (3 - 2 * entry);
    const spawnY = floorY - particleRise + (index % 3) * 2;
    const level = (Math.max(0, (life - 0.34) / 0.66)) ** 1.3;
    const radius = funnelRadius(level) * (1 + 0.4 * (1 - approach));
    const angle = phase + index * 2.399963 - turn * (0.55 * life + 1.3 * life ** 2);
    const vertex = project(angle, radius, level);
    const brightness = 0.67 + 0.16 * vertex.depth;
    return {
      x: vertex.x,
      y: spawnY + (vertex.y - spawnY) * approach,
      radius: 0.55 + 0.65 * (1 - life),
      opacity: Math.min(1, life / 0.12) * (1 - level) * brightness,
    };
  });

  return { well, strands, particles, shadingCenter: 50 + 24 * cosPitch };
}

export function watchArchivePortals(graph: HTMLElement, initialCamera: ArchiveCamera) {
  const portals = [...graph.querySelectorAll<SVGSVGElement>('.graph-portal-art')].flatMap((art) => {
    const node = art.closest<HTMLElement>('[data-icon]');
    if (!node) return [];
    const id = `portal-${nextPortalId++}`;
    const well = art.querySelector('.graph-portal-well')!;
    const strands = art.querySelector('.graph-portal-strands')!;
    art.querySelector('.graph-portal-light')!.id = `${id}-light`;
    const shading = art.querySelector('.graph-portal-depth')!;
    shading.id = `${id}-depth`;
    art.querySelector('.graph-portal-aperture')!.id = `${id}-aperture`;
    strands.setAttribute('clip-path', `url(#${id}-aperture)`);
    strands.setAttribute('stroke', `url(#${id}-light)`);
    well.setAttribute('fill', `url(#${id}-depth)`);
    return [{
      point: { x: Number(node.dataset.worldX), y: Number(node.dataset.worldY) },
      art,
      label: node.querySelector<HTMLElement>('.graph-label:not(.graph-watched-distant)'),
      well,
      shading,
      aperture: art.querySelector('.graph-portal-aperture path')!,
      rim: art.querySelector('.graph-portal-rim')!,
      strands,
      particles: [...art.querySelectorAll('circle')],
      visible: false,
      pitch: 0,
      particleRise: defaultParticleRise,
    }];
  });
  if (!portals.length) return;

  const reducedMotion = !allowMotion();
  let camera = initialCamera;
  let frame: number | undefined;
  function draw(elapsed: number) {
    for (const portal of portals) {
      if (!portal.visible) continue;
      const sprite = projectPortal({ pitch: portal.pitch, heading: camera.heading }, elapsed, portal.particleRise);
      portal.shading.setAttribute('cy', `${sprite.shadingCenter.toFixed(1)}%`);
      portal.well.setAttribute('d', sprite.well);
      portal.aperture.setAttribute('d', sprite.well);
      portal.rim.setAttribute('d', sprite.well);
      portal.strands.setAttribute('d', sprite.strands);
      portal.particles.forEach((element, index) => {
        const { x, y, radius, opacity } = sprite.particles[index];
        element.setAttribute('cx', x.toFixed(1));
        element.setAttribute('cy', y.toFixed(1));
        element.setAttribute('r', radius.toFixed(2));
        element.setAttribute('opacity', opacity.toFixed(2));
      });
    }
  }
  function update(view: ArchiveCamera) {
    camera = view;
    for (const portal of portals) {
      const projection = projectIcon(portal.point, view);
      portal.visible = projection.visible;
      if (!portal.visible) continue;

      portal.pitch = groundViewPitch(projection.ground, view);
      if (!portal.label) continue;

      const artBounds = portal.art.getBoundingClientRect();
      if (artBounds.width <= 0) continue;
      const labelBounds = portal.label.getBoundingClientRect();
      const svgUnitsPerPixel = spriteWidth / artBounds.width;
      const labelBottom = (labelBounds.bottom - artBounds.top) * svgUnitsPerPixel;
      portal.particleRise = Math.max(12, floorY - labelBottom - 4);
    }
    if (reducedMotion) draw(0);
  }
  function animate(now: number) {
    if (!graph.isConnected) return;
    draw(now / 1000);
    frame = requestAnimationFrame(animate);
  }
  update(initialCamera);
  if (!reducedMotion) animate(performance.now());
  return {
    update,
    stop() {
      if (frame !== undefined) cancelAnimationFrame(frame);
    },
  };
}
