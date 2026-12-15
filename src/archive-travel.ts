import {
  drawArchiveGrid,
  datastoreDiveCamera,
  interpolateCamera,
  connectionProperties,
  iconProperties,
  projectIcon,
  type ArchiveCamera,
} from './archive-camera.ts';
import { playArchiveEntry } from './archive-entry.ts';
import { playArchiveExit } from './archive-exit.ts';

const travelDuration = 520;
const datastoreDiveDuration = 760;
const datastoreReturnDuration = 480;
const dragThreshold = 4;
const graphSelector = '.archive-graph[data-camera]';
const renderedCameras = new WeakMap<HTMLElement, ArchiveCamera>();
// A gate unlock has no reader content.
const unlockedIcons = new Map<string, string | null>();
const playerGatePasswords = new Map<string, string>();
const graphResize = new ResizeObserver(([entry]) => {
  const graph = entry.target as HTMLElement;
  const floor = graph.querySelector<HTMLCanvasElement>('.graph-floor');
  if (floor) drawArchiveGrid(floor, renderedCameras.get(graph) ?? getCamera(graph));
});

function observeGraph(graph: HTMLElement) {
  graphResize.disconnect();
  graphResize.observe(graph);
}
let pending: AbortController | undefined;
let gateDepartureId: string | undefined;
let drag: {
  graph: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
  camera: ArchiveCamera;
  radiansPerPixel: number;
  draw?: (camera: ArchiveCamera) => void;
} | undefined;
let suppressPointerClick = false;

function getCamera(graph: HTMLElement): ArchiveCamera {
  return JSON.parse(graph.dataset.camera ?? 'null') as ArchiveCamera;
}

function applyProperties(element: HTMLElement, properties: Record<string, string>) {
  for (const [name, value] of Object.entries(properties)) element.style.setProperty(name, value);
}

function sceneRenderer(graph: HTMLElement) {
  const icons = Array.from(graph.querySelectorAll<HTMLElement>('[data-icon]'), (element) => ({
    element,
    id: element.dataset.icon,
    world: { x: Number(element.dataset.worldX), y: Number(element.dataset.worldY) },
  }));
  const connections = Array.from(graph.querySelectorAll<HTMLElement>('[data-from][data-to]'));
  const floor = graph.querySelector<HTMLCanvasElement>('.graph-floor');

  return (camera: ArchiveCamera) => {
    if (floor) drawArchiveGrid(floor, camera);
    renderedCameras.set(graph, camera);

    const points = new Map(icons.map(({ element, id, world }) => {
      const icon = projectIcon(world, camera);
      applyProperties(element, iconProperties(icon));
      return [id, icon] as const;
    }));

    for (const connection of connections) {
      const from = points.get(connection.dataset.from);
      const to = points.get(connection.dataset.to);
      if (!from || !to) continue;

      applyProperties(connection, connectionProperties(from, to));
    }
  };
}

function animateCamera(
  graph: HTMLElement,
  duration: number,
  signal: AbortSignal,
  cameraAt: (progress: number) => ArchiveCamera,
) {
  const draw = sceneRenderer(graph);

  return new Promise<void>((resolve) => {
    let firstFrame: number | undefined;

    function frame(timestamp: number) {
      if (signal.aborted) {
        resolve();
        return;
      }

      firstFrame ??= timestamp;
      const progress = Math.min((timestamp - firstFrame) / duration, 1);
      const eased = progress * progress * (3 - 2 * progress);
      draw(cameraAt(eased));

      if (progress === 1) resolve();
      else requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  });
}

async function enterDatastore(graph: HTMLElement, dialog: HTMLDialogElement) {
  if (pending || dialog.open) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dialog.showModal();
    return;
  }

  finishDrag();
  const controller = new AbortController();
  const { signal } = controller;
  pending = controller;
  const start = renderedCameras.get(graph) ?? getCamera(graph);

  try {
    await animateCamera(graph, datastoreDiveDuration, signal, (progress) => datastoreDiveCamera(start, progress));
    if (signal.aborted) return;

    await new Promise<void>((resolve) => {
      dialog.addEventListener('close', () => resolve(), { once: true });
      dialog.showModal();
    });
    if (signal.aborted) return;

    await animateCamera(graph, datastoreReturnDuration, signal, (progress) => datastoreDiveCamera(start, 1 - progress));
  } finally {
    if (pending === controller) pending = undefined;
  }
}

function updateIconAccess(page: HTMLElement) {
  const gateTrigger = page.querySelector<HTMLButtonElement>('[data-gate-trigger]');
  const currentId = gateTrigger?.closest<HTMLElement>('[data-icon]')?.dataset.icon;
  if (gateTrigger && currentId) {
    const unlocked = unlockedIcons.has(currentId);
    const canLeave = unlocked || gateDepartureId === currentId;
    for (const link of page.querySelectorAll<HTMLAnchorElement>('[data-gate-destination]')) {
      if (canLeave) {
        link.setAttribute('href', link.dataset.gateDestination ?? '');
        link.removeAttribute('aria-disabled');
        link.removeAttribute('role');
      } else {
        link.removeAttribute('href');
        link.setAttribute('aria-disabled', 'true');
        link.setAttribute('role', 'link');
      }
    }
    for (const edge of page.querySelectorAll('[data-gate-edge]')) {
      edge.classList.toggle('graph-connection--blocked', !canLeave);
    }
    gateTrigger.classList.toggle('graph-decrypt', !unlocked);
    gateTrigger.classList.toggle('graph-gate-lock', unlocked);
    gateTrigger.setAttribute('aria-controls', unlocked ? 'gate-lock-window' : 'decrypt-window');
    const action = gateTrigger.querySelector('.graph-enter-action');
    if (action) action.textContent = unlocked ? 'Lock' : 'Decrypt';
  }

  for (const position of page.querySelectorAll<HTMLElement>('[data-icon]')) {
    const unlocked = Boolean(position.dataset.icon && unlockedIcons.has(position.dataset.icon));
    position.querySelector('.graph-symbol--gate')?.classList.toggle('graph-symbol--unlocked', unlocked);
    const lock = position.querySelector<HTMLButtonElement>('.graph-gate-label .graph-gate-lock');
    if (lock) lock.hidden = !unlocked || !position.querySelector('.graph-destination[href]');
    if (unlocked) position.querySelector('.graph-lock')?.remove();
  }

  const form = page.querySelector<HTMLFormElement>('.icon-decrypt');
  if (!form?.dataset.iconId) return;
  const content = unlockedIcons.get(form.dataset.iconId);
  if (typeof content !== 'string') return;

  const trigger = page.querySelector<HTMLButtonElement>('.graph-decrypt');
  const dialog = page.querySelector<HTMLDialogElement>('#datastore-window');
  const reader = dialog?.querySelector<HTMLElement>('.icon-information');
  if (!trigger || !dialog || !reader) return;

  reader.innerHTML = content;
  form.closest('dialog')?.remove();
  trigger.classList.remove('graph-decrypt');
  trigger.setAttribute('aria-controls', dialog.id);
  const action = trigger.querySelector('.graph-enter-action');
  if (action) action.textContent = 'Enter';
  return dialog;
}

async function confirmGateLock(button: HTMLButtonElement) {
  const page = button.closest<HTMLElement>('main.archive-page');
  const position = button.closest<HTMLElement>('[data-icon]');
  const iconId = position?.dataset.icon;
  const dialog = page?.querySelector<HTMLDialogElement>('#gate-lock-window');
  const password = dialog?.querySelector<HTMLInputElement>('#gate-new-code');
  if (pending || !page || !position || !iconId || unlockedIcons.get(iconId) !== null || !dialog || dialog.open || !password) return;

  const name = position.querySelector('.graph-label-text')?.textContent?.trim();
  const title = dialog.querySelector('#gate-lock-title');
  if (title) title.textContent = name ? `Lock ${name}?` : 'Lock this gate?';
  const atGate = position.matches('.graph-position--current');
  const description = dialog.querySelector('#gate-lock-description');
  if (description) {
    description.textContent = atGate
      ? 'You can leave through any connection after locking. You’ll need the access code to open it again.'
      : 'You’ll need the access code to open it again.';
  }
  dialog.returnValue = '';
  password.value = '';

  await new Promise<void>((resolve) => {
    dialog.addEventListener('close', () => resolve(), { once: true });
    dialog.showModal();
  });
  const newPassword = password.value;
  password.value = '';
  if (dialog.returnValue !== 'lock' || pending || !page.isConnected || unlockedIcons.get(iconId) !== null) return;

  if (newPassword) playerGatePasswords.set(iconId, newPassword);
  unlockedIcons.delete(iconId);
  if (atGate) gateDepartureId = iconId;
  updateIconAccess(page);
  if (button.hidden) position.querySelector<HTMLElement>('.graph-destination[href]')?.focus({ preventScroll: true });
}

async function decryptIcon(form: HTMLFormElement) {
  const page = form.closest<HTMLElement>('main.archive-page');
  const graph = page?.querySelector<HTMLElement>(graphSelector);
  const dialog = form.closest('dialog');
  const password = form.querySelector<HTMLInputElement>('input[name="code"]');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const status = form.querySelector<HTMLElement>('.icon-decrypt-status');
  const iconId = form.dataset.iconId;
  if (!page || !graph || !dialog?.open || !password || !submit || !status || !iconId || submit.disabled) return;

  const controller = new AbortController();
  const cancel = () => controller.abort();
  dialog.addEventListener('close', cancel, { once: true });
  submit.disabled = true;
  status.textContent = 'Decrypting…';

  try {
    const playerPassword = playerGatePasswords.get(iconId);
    const response = playerPassword === undefined
      ? await fetch(form.action, {
        method: 'POST',
        body: new URLSearchParams({ code: password.value }),
        signal: controller.signal,
      })
      : undefined;
    if (response ? response.status === 403 : password.value !== playerPassword) {
      status.textContent = 'Incorrect access code.';
      password.focus();
      password.select();
      return;
    }
    if (response && !response.ok) throw new Error('Icon unavailable');
    const content = !response || response.status === 204 ? null : await response.text();
    if (!dialog.open || controller.signal.aborted) return;

    unlockedIcons.set(iconId, content);
    form.reset();
    status.textContent = '';
    dialog.removeEventListener('close', cancel);
    dialog.close();
    const reader = updateIconAccess(page);
    if (reader) void enterDatastore(graph, reader);
    else page.querySelector<HTMLElement>('.graph-destination[href]')?.focus({ preventScroll: true });
  } catch {
    if (!controller.signal.aborted) status.textContent = 'Could not decrypt. Try again.';
  } finally {
    dialog.removeEventListener('close', cancel);
    submit.disabled = false;
  }
}

function readTrail(state: { trail?: unknown } | null): string[] {
  const trail = state?.trail;
  return Array.isArray(trail) && trail.every((id) => typeof id === 'string') ? trail : [];
}

async function travel(url: string, trail: string[], mode: 'push' | 'pop' | 'restore') {
  finishDrag();
  pending?.abort();
  const controller = new AbortController();
  pending = controller;

  const page = document.querySelector<HTMLElement>('main.archive-page');
  const graph = page?.querySelector<HTMLElement>(graphSelector);
  page?.querySelector<HTMLDialogElement>('dialog[open]')?.close();
  graph?.setAttribute('aria-busy', 'true');

  try {
    const from = trail.at(-1);
    const approach = mode === 'push'
      ? graph?.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon
      : history.state?.approach;
    const headers = new Headers();
    if (from) headers.set('X-Archive-From', from);
    if (typeof approach === 'string') headers.set('X-Archive-Approach', approach);
    const response = await fetch(url, {
      signal: controller.signal,
      headers,
    });
    if (!response.ok) throw new Error('Archive page unavailable');

    const nextDocument = new DOMParser().parseFromString(await response.text(), 'text/html');
    const nextPage = nextDocument.querySelector<HTMLElement>('main.archive-page');
    const nextGraph = nextPage?.querySelector<HTMLElement>(graphSelector);
    if (!page || !graph || !nextPage || !nextGraph) throw new Error('Archive graph unavailable');

    if (mode !== 'restore' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const start = renderedCameras.get(graph) ?? getCamera(graph);
      const destination = getCamera(nextGraph);
      await animateCamera(graph, travelDuration, controller.signal, (progress) => interpolateCamera(start, destination, progress));
    }
    if (controller.signal.aborted) return;

    if (mode === 'push') history.pushState({ archiveTravel: true, trail, approach }, '', url);
    if (gateDepartureId && nextGraph.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon !== gateDepartureId) {
      gateDepartureId = undefined;
    }
    if (unlockedIcons.size || gateDepartureId) updateIconAccess(nextPage);
    page.replaceWith(nextPage);
    observeGraph(nextGraph);
    document.title = nextDocument.title;
    if (mode !== 'restore') nextPage.querySelector<HTMLElement>('#icon-title')?.focus({ preventScroll: true });
  } catch {
    if (controller.signal.aborted) return;
    if (mode === 'push') location.assign(url);
    if (mode === 'pop') location.reload();
  } finally {
    if (pending === controller) {
      pending = undefined;
      graph?.removeAttribute('aria-busy');
    }
  }
}

function finishDrag(pointerId = drag?.pointerId) {
  if (!drag || drag.pointerId !== pointerId) return;
  const { graph, draw } = drag;
  drag = undefined;
  if (!draw) return;

  suppressPointerClick = true;
  graph.removeAttribute('data-dragging');
  if (pointerId !== undefined && graph.hasPointerCapture(pointerId)) {
    graph.releasePointerCapture(pointerId);
  }
}

document.addEventListener('pointerdown', (event) => {
  if (
    (event.pointerType !== 'mouse' && event.pointerType !== 'touch')
    || event.button !== 0 || !event.isPrimary || drag
  ) return;
  suppressPointerClick = false;
  if (pending || !(event.target instanceof Element)) return;

  const graph = event.target.closest<HTMLElement>(graphSelector);
  if (!graph) return;

  drag = {
    graph,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    camera: renderedCameras.get(graph) ?? getCamera(graph),
    radiansPerPixel: 2 * Math.PI / Math.max(graph.clientWidth, 420),
  };
});

document.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.pointerId) return;
  if (event.pointerType === 'mouse' && !(event.buttons & 1)) {
    finishDrag(event.pointerId);
    return;
  }

  const dx = event.clientX - drag.startX;
  if (!drag.draw) {
    if (Math.abs(dx) < dragThreshold) return;
    if (event.pointerType === 'touch' && Math.abs(dx) <= Math.abs(event.clientY - drag.startY)) return;
    drag.graph.setPointerCapture(event.pointerId);
    drag.graph.setAttribute('data-dragging', '');
    drag.draw = sceneRenderer(drag.graph);
  }

  event.preventDefault();
  drag.draw({ ...drag.camera, heading: drag.camera.heading - dx * drag.radiansPerPixel });
});

for (const event of ['pointerup', 'pointercancel'] as const) {
  document.addEventListener(event, ({ pointerId }) => finishDrag(pointerId));
}
document.addEventListener('lostpointercapture', ({ target, pointerId }) => {
  // A touch starting on a child loses implicit capture when the graph takes over.
  if (target === drag?.graph) finishDrag(pointerId);
});
window.addEventListener('blur', () => finishDrag());

document.addEventListener('keydown', (event) => {
  if (
    pending || drag || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey
    || !(event.target instanceof Element) || !['ArrowLeft', 'ArrowRight'].includes(event.key)
  ) return;

  const graph = event.target.closest<HTMLElement>(graphSelector);
  if (!graph) return;

  event.preventDefault();
  const camera = renderedCameras.get(graph) ?? getCamera(graph);
  const turn = event.key === 'ArrowLeft' ? -Math.PI / 12 : Math.PI / 12;
  sceneRenderer(graph)({ ...camera, heading: camera.heading + turn });
});

const initialGraph = document.querySelector<HTMLElement>(graphSelector);
if (initialGraph) observeGraph(initialGraph);
playArchiveEntry();

const initialTrail = readTrail(history.state);
history.replaceState({ ...history.state, archiveTravel: true, trail: initialTrail }, '');
if (initialTrail.length || typeof history.state?.approach === 'string') void travel(location.href, initialTrail, 'restore');

document.addEventListener('submit', (event) => {
  if (!(event.target instanceof HTMLFormElement) || !event.target.matches('.icon-decrypt')) return;
  event.preventDefault();
  void decryptIcon(event.target);
});

document.addEventListener('click', (event) => {
  if (
    event.defaultPrevented || event.button !== 0 ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
    !(event.target instanceof Element)
  ) return;

  if (suppressPointerClick && event.detail > 0) {
    suppressPointerClick = false;
    event.preventDefault();
    return;
  }

  const disconnect = event.target.closest<HTMLAnchorElement>('.archive-disconnect[href]');
  if (disconnect && playArchiveExit(disconnect.href)) {
    event.preventDefault();
    return;
  }

  const lock = event.target.closest<HTMLButtonElement>('.graph-gate-lock');
  if (lock) {
    void confirmGateLock(lock);
    return;
  }

  const enter = event.target.closest('.graph-enter');
  if (enter) {
    const graph = enter.closest<HTMLElement>(graphSelector);
    const encrypted = enter.matches('.graph-decrypt');
    const dialog = graph?.parentElement?.querySelector<HTMLDialogElement>(encrypted ? '#decrypt-window' : '#datastore-window');
    if (!graph || !dialog || pending || dialog.open) return;
    if (encrypted) dialog.showModal();
    else void enterDatastore(graph, dialog);
    return;
  }

  const link = event.target.closest<HTMLAnchorElement>('.graph-destination[href]');
  if (!link || link.target || link.origin !== location.origin) return;

  const graph = link.closest(graphSelector);
  const currentId = graph?.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
  const targetId = link.closest<HTMLElement>('[data-icon]')?.dataset.icon;
  if (!currentId || !targetId) return;

  event.preventDefault();
  if (pending) return;

  const trail = readTrail(history.state);
  const nextTrail = targetId === trail.at(-1) ? trail.slice(0, -1) : [...trail, currentId];
  void travel(link.href, nextTrail, 'push');
});

window.addEventListener('popstate', (event) => {
  document.querySelector<HTMLDialogElement>('.archive-exit[open]')?.close();
  if (event.state?.archiveTravel) void travel(location.href, readTrail(event.state), 'pop');
});
