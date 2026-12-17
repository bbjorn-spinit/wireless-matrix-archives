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

export function drawArchiveGrid(canvas: HTMLCanvasElement, camera: ArchiveCamera) {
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
  const centerY = height * skyCenter;
  const step = 0.4;
  const lineCount = 34;
  const extent = step * lineCount;
  const gridX = Math.floor(camera.origin.x / step) * step;
  const gridY = Math.floor(camera.origin.y / step) * step;
  const shading = context.createLinearGradient(0, centerY - unit * 7, 0, height);
  shading.addColorStop(0, '#8261f208');
  shading.addColorStop(0.35, '#8261f265');
  shading.addColorStop(1, '#8261f292');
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
}
