import { fitOverheadCamera, panOverheadCamera, type ArchiveCamera, type GraphPoint } from '../../archive-camera.ts';

export const surveyArtwork = `<svg class="graph-survey-art" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
  <path d="M4 10 14 5 26 10 36 5V30L26 35 14 30 4 35Z"/>
  <path d="M14 5V30M26 10V35" fill="none"/>
</svg>`;

export type SurveyIcon = {
  id: string;
  title: string;
  kind: string;
  encrypted: boolean;
  point: GraphPoint;
  neighbors: string[];
  watched: boolean;
};

export type SurveyNetwork = Map<string, SurveyIcon>;

export function readSurveyNetwork(graph: HTMLElement): SurveyNetwork {
  if (!graph.dataset.surveyNetwork) return new Map();
  const icons: SurveyIcon[] = JSON.parse(graph.dataset.surveyNetwork);
  return new Map(icons.map(icon => [icon.id, icon]));
}

export function scanSurvey(
  network: SurveyNetwork,
  source: string,
  mode: string | undefined,
  targets: string[],
  gateOpen: (id: string) => boolean,
): Set<string> {
  if (mode === 'all') return new Set(network.keys());
  if (mode === 'selected') return new Set(targets.filter(id => network.has(id)));
  if (mode !== 'reachable' || !network.has(source)) return new Set();

  const reachable = new Set([source]);
  for (const id of reachable) {
    const icon = network.get(id);
    if (!icon || (icon.kind === 'gate' && !gateOpen(id))) continue;
    for (const neighbor of icon.neighbors) {
      if (network.has(neighbor)) reachable.add(neighbor);
    }
  }
  return reachable;
}

export function* surveyEdges(network: SurveyNetwork, visible: ReadonlySet<string>) {
  for (const from of visible) {
    for (const to of network.get(from)?.neighbors ?? []) {
      if (from < to && visible.has(to)) yield [from, to] as const;
    }
  }
}

export function bindSurveyPanAndZoom(
  graph: HTMLElement,
  controls: HTMLElement,
  points: GraphPoint[],
  initial: ArchiveCamera,
  draw: (camera: ArchiveCamera) => void,
  signal: AbortSignal,
) {
  let camera = initial;
  let fit = initial;
  const setCamera = (next: ArchiveCamera) => {
    camera = next;
    draw(camera);
  };

  function zoom(factor: number) {
    const height = fit.rise ?? 1;
    setCamera({ ...camera, rise: Math.max(height * 0.2, Math.min(height * 3, (camera.rise ?? height) * factor)) });
  }

  for (const button of controls.querySelectorAll<HTMLButtonElement>('[data-survey-zoom]')) {
    button.addEventListener('click', () => {
      if (button.dataset.surveyZoom === 'reset') {
        fit = fitOverheadCamera(points, { x: graph.clientWidth, y: graph.clientHeight });
        setCamera(fit);
      } else {
        zoom(button.dataset.surveyZoom === 'in' ? 0.8 : 1.25);
      }
    }, { signal });
  }
  graph.addEventListener('wheel', (event) => {
    if (controls.contains(event.target as Node)) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 0.8 : 1.25);
  }, { passive: false, signal });
  graph.addEventListener('keydown', (event) => {
    if (event.target !== graph) return;
    const directions: Record<string, GraphPoint> = {
      ArrowLeft: { x: 1, y: 0 }, ArrowRight: { x: -1, y: 0 },
      ArrowUp: { x: 0, y: 1 }, ArrowDown: { x: 0, y: -1 },
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    setCamera(panOverheadCamera(camera, {
      x: direction.x * graph.clientWidth / 10,
      y: direction.y * graph.clientHeight / 10,
    }, Math.min(graph.clientWidth, graph.clientHeight)));
  }, { signal });

  let drag: { id: number; x: number; y: number; camera: ArchiveCamera } | undefined;
  graph.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag || controls.contains(event.target as Node)) return;
    graph.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, camera };
  }, { signal });
  graph.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    setCamera(panOverheadCamera(drag.camera, {
      x: event.clientX - drag.x, y: event.clientY - drag.y,
    }, Math.min(graph.clientWidth, graph.clientHeight)));
  }, { signal });
  graph.addEventListener('lostpointercapture', () => { drag = undefined; }, { signal });
  signal.addEventListener('abort', () => {
    if (drag && graph.hasPointerCapture(drag.id)) graph.releasePointerCapture(drag.id);
  }, { once: true });
}
