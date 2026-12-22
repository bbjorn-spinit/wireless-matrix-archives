import { readArchiveColors } from './archive-theme.ts';

export type GraphPoint = { x: number; y: number };

export type ArchiveCamera = {
  origin: GraphPoint;
  heading: number;
  advance?: number;
  rise?: number;
  tilt?: number;
};

type ViewPoint = GraphPoint & { depth: number };
export type ProjectedIcon = {
  ground: ViewPoint;
  point: GraphPoint;
  lift: number;
  scale: number;
  visible: boolean;
};

const lens = 50;
const eyeHeight = 0.16;
const standOff = 0.36;
const pitch = 0.11;
const iconNearPlane = 0.14;
const floorNearPlane = 0.015;
const skyCenter = 0.43;
const iconElevation = 0.045;

function cameraPoint(world: GraphPoint, camera: ArchiveCamera, elevation = 0): ViewPoint {
  const x = world.x - camera.origin.x;
  const y = world.y - camera.origin.y;
  const sin = Math.sin(camera.heading);
  const cos = Math.cos(camera.heading);
  const forward = x * sin + y * cos + standOff - (camera.advance ?? 0);
  const down = eyeHeight + (camera.rise ?? 0) - elevation;
  const angle = pitch + (camera.tilt ?? 0);
  return {
    x: x * cos - y * sin,
    y: down * Math.cos(angle) - forward * Math.sin(angle),
    depth: forward * Math.cos(angle) + down * Math.sin(angle),
  };
}

function project(point: ViewPoint, minimumDepth = iconNearPlane): GraphPoint {
  const factor = lens / Math.max(point.depth, minimumDepth);
  return { x: point.x * factor, y: point.y * factor };
}

function clipAndProject(from: ViewPoint, to: ViewPoint): [GraphPoint, GraphPoint] | null {
  if (from.depth < floorNearPlane && to.depth < floorNearPlane) return null;

  function clip(point: ViewPoint, other: ViewPoint) {
    if (point.depth >= floorNearPlane) return point;
    const t = (floorNearPlane - point.depth) / (other.depth - point.depth);
    return {
      x: point.x + (other.x - point.x) * t,
      y: point.y + (other.y - point.y) * t,
      depth: floorNearPlane,
    };
  }

  return [project(clip(from, to), floorNearPlane), project(clip(to, from), floorNearPlane)];
}

export function projectFloorSegment(from: GraphPoint, to: GraphPoint, camera: ArchiveCamera) {
  return clipAndProject(cameraPoint(from, camera), cameraPoint(to, camera));
}

export function interpolateCamera(from: ArchiveCamera, to: ArchiveCamera, progress: number): ArchiveCamera {
  const mix = (start: number, end: number) => start + (end - start) * progress;
  const turn = to.heading - from.heading;

  return {
    origin: {
      x: mix(from.origin.x, to.origin.x),
      y: mix(from.origin.y, to.origin.y),
    },
    heading: from.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * progress,
    advance: mix(from.advance ?? 0, to.advance ?? 0),
    rise: mix(from.rise ?? 0, to.rise ?? 0),
    tilt: mix(from.tilt ?? 0, to.tilt ?? 0),
  };
}

export function datastoreDiveCamera(camera: ArchiveCamera, progress: number): ArchiveCamera {
  const advance = 0.24 * progress;
  const rise = 0.115 * Math.sin(Math.PI * progress) - 0.055 * progress;
  const lookDown = Math.atan2(eyeHeight + rise - iconElevation / 2, standOff - advance);
  const aim = 1 - (1 - progress) ** 3;

  return {
    ...camera,
    advance,
    rise,
    tilt: (lookDown - pitch) * aim,
  };
}

export function portalDescentCamera(camera: ArchiveCamera, progress: number): ArchiveCamera {
  const pull = progress ** 1.8;
  const advance = standOff * pull;
  const rise = 0.09 * Math.sin(Math.PI * progress) - 0.012 * pull;
  const lookDown = Math.atan2(eyeHeight + rise, standOff - advance);
  const aim = 1 - (1 - progress) ** 2;

  return { ...camera, advance, rise, tilt: (lookDown - pitch) * aim };
}

export function fitOverheadCamera(points: Iterable<GraphPoint>, viewport: GraphPoint): ArchiveCamera {
  let left = Infinity;
  let right = -Infinity;
  let near = Infinity;
  let far = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    near = Math.min(near, y);
    far = Math.max(far, y);
  }
  const shortSide = Math.min(viewport.x, viewport.y);
  const height = Math.max(0.9, lens * shortSide / 100 * Math.max(
    (right - left) / Math.max(1, viewport.x * 0.72),
    (far - near) / Math.max(1, viewport.y * 0.66),
  ));
  const yOffset = (0.5 - skyCenter) * viewport.y * height * 100 / (lens * Math.max(1, shortSide));
  return {
    origin: { x: (left + right) / 2, y: (near + far) / 2 + yOffset },
    heading: 0,
    advance: standOff,
    rise: height - eyeHeight,
    tilt: Math.PI / 2 - pitch,
  };
}

export function panOverheadCamera(camera: ArchiveCamera, delta: GraphPoint, shortSide: number): ArchiveCamera {
  const scale = 100 * (eyeHeight + (camera.rise ?? 0)) / (lens * Math.max(1, shortSide));
  return { ...camera, origin: { x: camera.origin.x - delta.x * scale, y: camera.origin.y + delta.y * scale } };
}

export function groundViewPitch(ground: ViewPoint, camera: ArchiveCamera) {
  return Math.atan2(ground.y, ground.depth) + pitch + (camera.tilt ?? 0);
}

function pointProperties(point: GraphPoint) {
  return {
    '--x': `calc(50% + ${point.x}cqmin)`,
    '--y': `calc(${skyCenter * 100}% + ${point.y}cqmin)`,
  };
}

export function projectIcon(world: GraphPoint, camera: ArchiveCamera): ProjectedIcon {
  const ground = cameraPoint(world, camera);
  const point = project(ground);
  return {
    ground,
    point,
    lift: point.y - project(cameraPoint(world, camera, iconElevation)).y,
    scale: 0.46 / Math.max(ground.depth, iconNearPlane),
    visible: ground.depth >= iconNearPlane,
  };
}

export function iconProperties(icon: ProjectedIcon) {
  return {
    ...pointProperties(icon.point),
    '--icon-lift': `${icon.lift}cqmin`,
    '--icon-scale': String(icon.scale),
    '--icon-layer': String(Math.max(1, Math.round(icon.scale * 1000))),
    '--in-view': icon.visible ? 'block' : 'none',
  };
}

export function connectionProperties(from: ProjectedIcon, to: ProjectedIcon) {
  const segment = clipAndProject(from.ground, to.ground);
  if (!segment) return { '--in-view': 'none' };
  const [start, end] = segment;
  return {
    ...pointProperties(start),
    '--dx': `${end.x - start.x}cqmin`,
    '--dy': `${end.y - start.y}cqmin`,
    '--in-view': 'block',
  };
}

const gridColors = new WeakMap<HTMLCanvasElement, string[]>();

function drawOverheadGrid(
  context: CanvasRenderingContext2D,
  camera: ArchiveCamera,
  width: number,
  height: number,
  unit: number,
  color: string,
) {
  const pixelsPerWorldUnit = unit * lens / (eyeHeight + (camera.rise ?? 0));
  const fineSpacing = pixelsPerWorldUnit * 0.4;
  // At wide zoom levels, keep every other line until the grid is readable again.
  const step = 0.4 * 2 ** Math.max(0, Math.ceil(Math.log2(14 / fineSpacing)));
  const spacing = step * pixelsPerWorldUnit;
  const anchor = project(cameraPoint({
    x: Math.floor(camera.origin.x / step) * step,
    y: Math.floor(camera.origin.y / step) * step,
  }, camera));
  const wrap = (coordinate: number) => ((coordinate % spacing) + spacing) % spacing;
  const firstX = wrap(width / 2 + anchor.x * unit);
  const firstY = wrap(height * skyCenter + anchor.y * unit);

  context.strokeStyle = color;
  context.lineWidth = 0.85;
  context.beginPath();
  for (let x = firstX; x <= width; x += spacing) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  for (let y = firstY; y <= height; y += spacing) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();
}

export function drawArchiveGrid(canvas: HTMLCanvasElement, camera: ArchiveCamera, survey = false) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const context = canvas.getContext('2d');
  if (!width || !height || !context) return;

  const ratio = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);

  const unit = Math.min(width, height) / 100;
  let colors = gridColors.get(canvas);
  if (!colors) {
    colors = readArchiveColors(canvas, [
      '--archive-grid-overhead', '--archive-grid-far', '--archive-grid-mid', '--archive-grid-near',
    ]);
    gridColors.set(canvas, colors);
  }
  const [overheadColor, farColor, midColor, nearColor] = colors;
  const angle = pitch + (camera.tilt ?? 0);
  const overhead = survey ? Math.max(0, Math.min(1, (angle - 1.43) / (Math.PI / 2 - 1.43))) : 0;
  if (overhead > 0) {
    context.globalAlpha = overhead;
    drawOverheadGrid(context, camera, width, height, unit, overheadColor);
    context.globalAlpha = 1;
    if (overhead === 1) return;
  }
  context.globalAlpha = 1 - overhead;

  const centerY = height * skyCenter;
  const step = 0.4;
  const lineCount = 34;
  const extent = step * lineCount;
  const gridX = Math.floor(camera.origin.x / step) * step;
  const gridY = Math.floor(camera.origin.y / step) * step;
  const shading = context.createLinearGradient(0, centerY - unit * 7, 0, height);
  shading.addColorStop(0, farColor);
  shading.addColorStop(0.35, midColor);
  shading.addColorStop(1, nearColor);
  context.strokeStyle = shading;
  context.lineWidth = 0.85;
  context.beginPath();

  const trace = (from: GraphPoint, to: GraphPoint) => {
    const segment = projectFloorSegment(from, to, camera);
    if (!segment) return;
    const [start, end] = segment;
    context.moveTo(width / 2 + start.x * unit, centerY + start.y * unit);
    context.lineTo(width / 2 + end.x * unit, centerY + end.y * unit);
  };

  for (let index = -lineCount; index <= lineCount; index += 1) {
    const x = gridX + step * index;
    const y = gridY + step * index;
    trace({ x, y: gridY - extent }, { x, y: gridY + extent });
    trace({ x: gridX - extent, y }, { x: gridX + extent, y });
  }
  context.stroke();
  context.globalAlpha = 1;
}
