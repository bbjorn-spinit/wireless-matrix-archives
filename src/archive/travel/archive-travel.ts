import '../options/archive-options.ts';
import { allowCinematics, allowMotion, useSmoothTravel } from '../options/archive-motion.ts';
import {
  drawArchiveGrid,
  datastoreDiveCamera,
  interpolateCamera,
  connectionProperties,
  iconProperties,
  projectIcon,
  groundViewPitch,
  fitOverheadCamera,
  portalDescentCamera,
  type ArchiveCamera,
  type GraphPoint,
} from '../archive-camera.ts';
import { applyArchiveTheme } from '../archive-theme.ts';
import { createJumpRenderer, playArchiveEntry } from '../entry/archive-entry.ts';
import { playArchiveExit } from '../exit/archive-exit.ts';
import { portalArtwork, portalThroatFraction, watchArchivePortals } from '../portal/archive-portal.ts';
import { controlArtwork } from '../control/archive-control.ts';
import { fightWhiteIce } from '../ice-combat/archive-ice-combat.ts';
import { bindSurveyPanAndZoom, readSurveyNetwork, scanSurvey, surveyArtwork, surveyEdges, type SurveyIcon } from '../survey/archive-survey.ts';
import { activeWatchRules, advanceIce, animateIceDetection, drawIce, readButtonEyePosition, readIceNetwork, readWatchEyeColors, restoreWatchEyeColors, showIceIntent, spawnIce, type IceAlert, type IceNetwork, type IceUnit } from '../ice/archive-ice.ts';

const travelDuration = 520;
const smoothTravelDuration = 820;
const datastoreDiveDuration = 760;
const datastoreReturnDuration = 480;
const portalDescentDuration = 1500;
const portalJumpStart = 600;
const portalJumpDuration = 2020;
const dragThreshold = 4;
const graphSelector = '.archive-graph[data-camera]';
const createArchiveRun = () => crypto.getRandomValues(new Uint32Array(2)).join('-');
let archiveRun = createArchiveRun();
const renderedCameras = new WeakMap<HTMLElement, ArchiveCamera>();
let portalScene: ReturnType<typeof watchArchivePortals>;
// Gate and Survey unlocks have no reader content.
const unlockedIcons = new Map<string, string | null>();
const playerGatePasswords = new Map<string, string>();
const exploredIcons = new Map<string, { point: GraphPoint; title: string; symbol: string; watched: boolean }>();
let surveyNetwork = new Map<string, SurveyIcon>();
const revealedIcons = new Set<string>();
let iceNetwork: IceNetwork = new Map();
let iceUnits: IceUnit[] = [];
let iceIntercepted = false;
let detectingIce: string[] = [];
let iceAlert: IceAlert | undefined;
let containmentNotice: ReturnType<typeof setTimeout> | undefined;
let encounter: Promise<boolean> | undefined;
const playerLockedGates = new Set<string>();
const gateOpenForIce = (id: string) => unlockedIcons.get(id) === null;
const graphResize = new ResizeObserver(([entry]) => {
  const graph = entry.target as HTMLElement;
  const floor = graph.querySelector<HTMLCanvasElement>('.graph-floor');
  const camera = renderedCameras.get(graph) ?? getCamera(graph);
  if (floor) drawArchiveGrid(floor, camera, graph.hasAttribute('data-survey-open'));
  portalScene?.update(camera);
});

function observeGraph(graph: HTMLElement, eyeColors?: ReadonlyMap<string, string>) {
  const camera = getCamera(graph);
  const floor = graph.querySelector<HTMLCanvasElement>('.graph-floor');
  if (floor) drawArchiveGrid(floor, camera, graph.hasAttribute('data-survey-open'));
  surveyNetwork = readSurveyNetwork(graph);
  showExploredIcons(graph, camera);
  portalScene?.stop();
  portalScene = watchArchivePortals(graph, camera);
  if (eyeColors?.size) restoreWatchEyeColors(graph, eyeColors);
  graphResize.disconnect();
  graphResize.observe(graph);
  drawIce(graph, iceNetwork, iceUnits, camera);
  animateIceDetection(graph, detectingIce);
  previewIceRoute(graph);
}

function showExploredIcons(graph: HTMLElement, camera: ArchiveCamera, overhead = false) {
  const world = graph.querySelector('.graph-world');
  const current = graph.querySelector<HTMLElement>('.graph-position--current');
  if (!world || !current?.dataset.icon) return;

  const title = current.querySelector('.graph-label-text')?.textContent
    ?? current.querySelector('#icon-title')?.textContent ?? '';
  exploredIcons.set(current.dataset.icon, {
    point: { x: Number(current.dataset.worldX), y: Number(current.dataset.worldY) },
    title: title.trim(),
    symbol: current.querySelector('.graph-symbol')?.className ?? 'graph-symbol graph-symbol--junction',
    watched: current.dataset.iceWatched !== undefined,
  });

  const rendered = new Map(Array.from(graph.querySelectorAll<HTMLElement>('[data-icon]'), (icon) => [icon.dataset.icon, icon]));
  const known = new Map(exploredIcons);
  for (const id of revealedIcons) {
    const icon = surveyNetwork.get(id);
    if (!known.has(id) && icon) {
      known.set(id, { ...icon, symbol: `graph-symbol graph-symbol--${icon.kind}` });
    }
  }

  for (const [id, explored] of known) {
    const existing = rendered.get(id);
    if (existing && ((!overhead && !revealedIcons.has(id)) || !existing.matches('.graph-position--distant:not(.graph-position--explored)'))) continue;
    existing?.remove();

    const marker = document.createElement('div');
    marker.className = 'graph-position graph-position--distant graph-position--explored';
    marker.dataset.icon = id;
    marker.dataset.worldX = String(explored.point.x);
    marker.dataset.worldY = String(explored.point.y);
    marker.setAttribute('role', 'img');
    marker.setAttribute('aria-label', `${exploredIcons.has(id) ? 'Visited' : 'Revealed'} icon: ${explored.title}`);
    if (explored.watched) {
      marker.dataset.iceWatched = '';
      marker.setAttribute('aria-description', 'Watched by I.C.E.');
    }

    const pad = document.createElement('span');
    pad.className = 'graph-pad';
    const icon = document.createElement('span');
    icon.className = 'graph-icon graph-distant';
    const glyph = document.createElement('span');
    glyph.className = explored.symbol;
    if (glyph.classList.contains('graph-symbol--gate')) {
      glyph.classList.toggle('graph-symbol--unlocked', gateOpenForIce(id));
    }
    if (glyph.classList.contains('graph-symbol--portal')) {
      marker.setAttribute('data-portal', '');
      glyph.innerHTML = portalArtwork;
    } else if (glyph.classList.contains('graph-symbol--survey')) {
      glyph.innerHTML = surveyArtwork;
    } else if (glyph.classList.contains('graph-symbol--control')) {
      glyph.innerHTML = controlArtwork;
    }
    const label = document.createElement('span');
    label.className = 'graph-label';
    label.textContent = explored.title;
    icon.append(glyph, label);
    marker.append(pad, icon);
    applyProperties(marker, iconProperties(projectIcon(explored.point, camera)));
    world.prepend(marker);
  }
  if (!revealedIcons.size && !overhead) return;
  const visible = new Set(known.keys());
  const renderedEdges = new Set([...world.querySelectorAll<HTMLElement>('[data-from][data-to]')]
    .map(edge => JSON.stringify([edge.dataset.from, edge.dataset.to].sort())));
  for (const [from, to] of surveyEdges(surveyNetwork, visible)) {
    if (renderedEdges.has(JSON.stringify([from, to]))) continue;
    const source = surveyNetwork.get(from);
    const target = surveyNetwork.get(to);
    if (!source || !target) continue;

    const edge = document.createElement('span');
    edge.className = 'graph-connection graph-connection--surveyed';
    edge.dataset.from = from;
    edge.dataset.to = to;
    edge.setAttribute('aria-hidden', 'true');
    applyProperties(edge, connectionProperties(projectIcon(source.point, camera), projectIcon(target.point, camera)));
    world.prepend(edge);
  }
}

function previewIceRoute(graph: HTMLElement, buttonEyeOrigin?: DOMRect) {
  const player = graph.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
  if (player) showIceIntent(graph, iceNetwork, iceUnits, player, gateOpenForIce, iceAlert, containmentNotice !== undefined, buttonEyeOrigin);
}

function commitIceTurn(next: IceUnit[], { icon, event }: IceAlert) {
  const newlyAlerted = next.filter((unit, index) =>
    unit.status === 'pursuing' && iceUnits[index].status !== 'pursuing',
  ).map(({ spawner }) => spawner);
  if (event === 'arrival' || newlyAlerted.length) {
    detectingIce = newlyAlerted;
    iceAlert = newlyAlerted.length ? { icon, event } : undefined;
  }
  if (next.some((unit, index) => unit.status === 'contained' && iceUnits[index].status === 'pursuing')
    && !next.some(({ status }) => status === 'pursuing')) {
    clearTimeout(containmentNotice);
    containmentNotice = setTimeout(() => {
      containmentNotice = undefined;
      const graph = document.querySelector<HTMLElement>(graphSelector);
      if (graph) previewIceRoute(graph);
    }, 3000);
  } else if (next.some(({ status }) => status === 'pursuing')) {
    clearTimeout(containmentNotice);
    containmentNotice = undefined;
  }
  iceUnits = next;
}

function interceptingIce(player: string) {
  return iceUnits.filter(({ at, status }) => at === player && status === 'pursuing');
}

function forceJackOut(interceptor: 'black' | 'white') {
  iceIntercepted = true;
  if (!playArchiveExit('/', interceptor)) location.replace('/');
  return false;
}

function removeIce(graph: HTMLElement, spawner: string) {
  iceUnits = iceUnits.filter((unit) => unit.spawner !== spawner);
  detectingIce = detectingIce.filter((id) => id !== spawner);
  if (!detectingIce.length) iceAlert = undefined;
  drawIce(graph, iceNetwork, iceUnits, renderedCameras.get(graph) ?? getCamera(graph));
  previewIceRoute(graph);
}

async function resolveIceIntercept(graph: HTMLElement, player: string) {
  const attackers = interceptingIce(player);
  if (attackers.some(({ type }) => type === 'black')) return forceJackOut('black');
  for (const attacker of attackers) {
    const dialog = graph.parentElement?.querySelector<HTMLDialogElement>('#ice-combat');
    if (!dialog || !await fightWhiteIce(dialog, attacker.difficulty)) return forceJackOut('white');
    removeIce(graph, attacker.spawner);
  }
  return true;
}

async function checkIceIntercept(graph: HTMLElement, player: string) {
  if (encounter) return encounter;
  if (!interceptingIce(player).length) return true;
  document.querySelector<HTMLDialogElement>('#archive-options[open], #archive-jack-out[open]')?.close();
  encounter = resolveIceIntercept(graph, player);
  try {
    return await encounter;
  } finally {
    encounter = undefined;
  }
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
  const startingIce = iceUnits;
  const icons = Array.from(graph.querySelectorAll<HTMLElement>('[data-icon]'), (element) => ({
    element,
    id: element.dataset.icon,
    world: { x: Number(element.dataset.worldX), y: Number(element.dataset.worldY) },
  }));
  const connections = Array.from(graph.querySelectorAll<HTMLElement>('[data-from][data-to]'));
  const floor = graph.querySelector<HTMLCanvasElement>('.graph-floor');

  return (camera: ArchiveCamera, nextIce?: IceUnit[], progress?: number) => {
    if (floor) drawArchiveGrid(floor, camera, graph.hasAttribute('data-survey-open'));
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
    drawIce(graph, iceNetwork, startingIce, camera, nextIce, progress);
    portalScene?.update(camera);
  };
}

function animateFrames(
  duration: number,
  signal: AbortSignal,
  draw: (elapsed: number) => void,
  ready = () => true,
) {
  return new Promise<void>((resolve) => {
    let firstFrame: number | undefined;

    function frame(timestamp: number) {
      if (signal.aborted) {
        resolve();
        return;
      }

      firstFrame ??= timestamp;
      const elapsed = timestamp - firstFrame;
      draw(elapsed);

      if (elapsed >= duration && ready()) resolve();
      else requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  });
}

function animateCamera(
  graph: HTMLElement,
  duration: number,
  signal: AbortSignal,
  cameraAt: (progress: number) => ArchiveCamera,
  nextIce?: IceUnit[],
  ease = (progress: number) => progress * progress * (3 - 2 * progress),
) {
  const draw = sceneRenderer(graph);
  return animateFrames(duration, signal, (elapsed) => {
    const progress = Math.min(elapsed / duration, 1);
    const eased = ease(progress);
    draw(cameraAt(eased), nextIce, eased);
  });
}

async function enterDatastore(graph: HTMLElement, dialog: HTMLDialogElement) {
  if (pending || dialog.open) return;
  if (!allowCinematics()) {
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

async function takeIceAction(graph: HTMLElement, icon?: string, buttonEyeOrigin?: DOMRect) {
  const player = graph.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
  if (!player || !iceUnits.length) return true;
  const target = icon ?? player;
  const turn = { player, icon: target, event: 'interaction' } as const;
  const nextIce = advanceIce(iceNetwork, iceUnits, turn, gateOpenForIce, playerLockedGates);
  const camera = renderedCameras.get(graph) ?? getCamera(graph);
  const moved = nextIce.some(({ at }, index) => at !== iceUnits[index].at);
  if (moved && allowMotion()) {
    finishDrag();
    const controller = new AbortController();
    pending = controller;
    try {
      const animation = animateCamera(graph, travelDuration, controller.signal, () => camera, nextIce);
      commitIceTurn(nextIce, turn);
      await animation;
      if (controller.signal.aborted) return false;
    } finally {
      if (pending === controller) pending = undefined;
    }
  } else {
    commitIceTurn(nextIce, turn);
  }

  drawIce(graph, iceNetwork, iceUnits, camera);
  animateIceDetection(graph, detectingIce);
  previewIceRoute(graph, buttonEyeOrigin);
  return checkIceIntercept(graph, player);
}

async function descendPortal(button: HTMLButtonElement) {
  const page = button.closest<HTMLElement>('main.archive-page');
  const graph = button.closest<HTMLElement>(graphSelector);
  if (!page || !graph || pending || button.disabled) return;

  const status = graph.querySelector('.graph-action-status');
  const destination = button.dataset.portalDestination;
  if (!destination) {
    if (status) status.textContent = 'Destination unavailable.';
    return;
  }

  if (status) status.textContent = '';
  button.disabled = true;
  let descent: AbortController | undefined;
  try {
    if (!await takeIceAction(graph) || !graph.isConnected || pending) return;

    finishDrag();
    const controller = new AbortController();
    const { signal } = controller;
    descent = pending = controller;
    let destinationReady = false;
    const loading = loadArchivePage(destination, { signal }).catch(() => undefined).finally(() => {
      destinationReady = true;
    });
    const start = renderedCameras.get(graph) ?? getCamera(graph);
    const animate = allowCinematics();
    const jumpLayer = animate ? graph.querySelector<HTMLElement>('.graph-portal-jump') : null;
    const skip = animate ? graph.querySelector<HTMLButtonElement>('.graph-portal-skip') : null;
    const motion = new AbortController();
    signal.addEventListener('abort', () => motion.abort(), { once: true });
    const restore = () => {
      button.disabled = false;
      if (pending !== controller) return;
      pending = undefined;
      graph.removeAttribute('data-descending');
      graph.style.removeProperty('--portal-descent');
      graph.style.removeProperty('--portal-jump');
      const restoreFocus = document.activeElement === skip || document.activeElement === graph;
      if (skip) skip.hidden = true;
      if (jumpLayer) jumpLayer.hidden = false;
      if (animate && graph.isConnected) {
        sceneRenderer(graph)(start);
        if (restoreFocus) button.focus({ preventScroll: true });
      }
    };
    signal.addEventListener('abort', restore, { once: true });
    // Restore the portal and controls if Back brings this document out of the page cache.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) controller.abort();
    }, { signal });

    if (animate) {
      graph.setAttribute('data-descending', '');
      if (skip) {
        skip.addEventListener('click', () => motion.abort(), { once: true, signal });
        skip.hidden = false;
        skip.focus({ preventScroll: true });
      }
      const canvas = jumpLayer?.querySelector('canvas');
      const vortex = button.querySelector('.graph-portal-art');
      const drawJump = canvas && createJumpRenderer(canvas, 1.7);
      const drawScene = sceneRenderer(graph);
      const duration = portalJumpStart + portalJumpDuration;
      let reachedVortex = false;
      const jumpHeight = 0.37;
      let throatY = jumpHeight;
      signal.addEventListener('abort', () => jumpLayer?.style.removeProperty('--jump-center-y'), { once: true });
      await animateFrames(duration, motion.signal, (elapsed) => {
        if (!reachedVortex) {
          const descent = Math.min(1, elapsed / portalDescentDuration);
          const eased = descent * descent * (3 - 2 * descent);
          graph.style.setProperty('--portal-descent', String(eased));
          const camera = portalDescentCamera(start, eased);
          drawScene(camera);
          if (elapsed >= portalJumpStart && vortex && jumpLayer) {
            const spriteBounds = vortex.getBoundingClientRect();
            const jumpBounds = jumpLayer.getBoundingClientRect();
            const { ground } = projectIcon(camera.origin, camera);
            const viewPitch = groundViewPitch(ground, camera);
            if (jumpBounds.height > 0) {
              throatY = (spriteBounds.top - jumpBounds.top + spriteBounds.height * portalThroatFraction(viewPitch))
                / jumpBounds.height;
            }
          }
          reachedVortex = descent === 1;
        }
        if (elapsed >= portalJumpStart) {
          const jumpTime = (elapsed - portalJumpStart) / portalJumpDuration;
          const jump = Math.min(1, jumpTime);
          graph.style.setProperty('--portal-jump', String(jump));
          // Follow the throat until the jump layer has covered the vortex.
          const lift = Math.min(1, Math.max(0, (jump - 0.35) / 0.5));
          const centerY = throatY + (jumpHeight - throatY) * lift * lift * (3 - 2 * lift);
          jumpLayer?.style.setProperty('--jump-center-y', `${centerY * 100}%`);
          drawJump?.(jumpTime, centerY);
        }
      }, () => destinationReady);
      if (motion.signal.aborted && !signal.aborted && !destinationReady) {
        graph.focus({ preventScroll: true });
        if (skip) skip.hidden = true;
        if (jumpLayer) jumpLayer.hidden = true;
        graph.style.removeProperty('--portal-descent');
        drawScene(start);
        if (status) status.textContent = 'Loading destination archive…';
      }
    }
    const next = await loading;
    if (signal.aborted || !graph.isConnected) return;
    if (!next) {
      if (status) status.textContent = 'Could not load the destination archive. Try again.';
      return;
    }

    const nextRun = createArchiveRun();
    history.pushState({ archiveTravel: nextRun }, '', next.url);
    archiveRun = nextRun;
    const revealLayer = motion.signal.aborted ? null : jumpLayer;
    if (revealLayer) {
      // Keep the jump in the departing archive's colors through the fade.
      const sourcePalette = getComputedStyle(revealLayer);
      for (const token of ['--archive-jump-core', '--archive-horizon', '--archive-void', '--archive-jump-glow', '--archive-jump-halo']) {
        revealLayer.style.setProperty(token, sourcePalette.getPropertyValue(token));
      }
      revealLayer.classList.add('graph-portal-jump--arrival');
      next.graph.append(revealLayer);
      if (skip) next.graph.append(skip);
    }
    applyArchiveTheme(next.themeRoot);
    page.replaceWith(next.page);
    document.title = next.title;
    const startingId = initializeArchive(next.graph);

    if (revealLayer) {
      skip?.focus({ preventScroll: true });
      const reveal = revealLayer.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: 450,
        easing: 'ease-out',
        fill: 'forwards',
      });
      motion.signal.addEventListener('abort', () => reveal.cancel(), { once: true });
      await reveal.finished.catch(() => undefined);
      revealLayer.remove();
      skip?.remove();
    }
    if (signal.aborted) return;
    (next.page.querySelector<HTMLElement>('#icon-title') ?? next.graph).focus({ preventScroll: true });
    if (startingId) await checkIceIntercept(next.graph, startingId);
  } finally {
    descent?.abort();
    button.disabled = false;
  }
}

function updateIconAccess(page: HTMLElement) {
  const graph = page.querySelector<HTMLElement>(graphSelector);
  if (graph) previewIceRoute(graph);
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
    const action = gateTrigger.querySelector('.graph-enter-action-text');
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
  const survey = page.querySelector<HTMLElement>('#survey-controls');
  const dialog = survey ?? page.querySelector<HTMLDialogElement>('#datastore-window');
  const trigger = page.querySelector<HTMLButtonElement>('.graph-decrypt');
  if (!trigger || !dialog || content === undefined) return;
  if (!survey) {
    const reader = dialog.querySelector<HTMLElement>('.icon-information');
    if (!reader || typeof content !== 'string') return;
    reader.innerHTML = content;
  }
  form.closest('dialog')?.remove();
  trigger.classList.remove('graph-decrypt');
  trigger.setAttribute('aria-controls', dialog.id);
  if (survey) {
    trigger.removeAttribute('aria-haspopup');
    trigger.setAttribute('aria-expanded', 'false');
  }
  const action = trigger.querySelector('.graph-enter-action-text');
  if (action) action.textContent = survey ? 'Display Map' : 'Enter';
  return dialog;
}

async function showSurvey(graph: HTMLElement, controls: HTMLElement) {
  const id = graph.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
  const world = graph.querySelector<HTMLElement>('.graph-world');
  if (!id || !world || pending || !graph.isConnected || !surveyNetwork.has(id)) return;
  const targets: string[] = JSON.parse(controls.dataset.targets ?? '[]');
  for (const revealed of scanSurvey(surveyNetwork, id, controls.dataset.mode, targets, gateOpenForIce)) {
    revealedIcons.add(revealed);
  }
  finishDrag();
  const start = renderedCameras.get(graph) ?? getCamera(graph);
  showExploredIcons(graph, start, true);
  portalScene?.stop();
  portalScene = watchArchivePortals(graph, start);

  const known = new Set([...exploredIcons.keys(), ...revealedIcons]);
  const knownKinds = new Set([...known].map(id => surveyNetwork.get(id)?.kind));
  for (const entry of controls.querySelectorAll<HTMLElement>('[data-survey-kind]')) {
    entry.hidden = !knownKinds.has(entry.dataset.surveyKind);
  }
  const watched = new Set(activeWatchRules(iceNetwork, iceUnits)
    .filter(rule => rule.arrival > 0 || rule.interaction > 0)
    .map(rule => rule.id));
  const badges: HTMLElement[] = [];
  const points: GraphPoint[] = [];
  const marked: HTMLElement[] = [];
  for (const position of world.querySelectorAll<HTMLElement>('[data-icon]')) {
    const nodeId = position.dataset.icon ?? '';
    const node = surveyNetwork.get(nodeId);
    if (!node || !known.has(nodeId)) continue;
    position.dataset.surveyVisible = nodeId === id ? 'current' : exploredIcons.has(nodeId) ? 'visited' : 'revealed';
    position.toggleAttribute('data-survey-locked', node.kind === 'gate' && !gateOpenForIce(nodeId));
    const encrypted = node.encrypted && node.kind !== 'gate' && !unlockedIcons.has(nodeId);
    if (encrypted || watched.has(nodeId)) {
      const status = document.createElement('span');
      status.className = 'survey-icon-status';
      status.setAttribute('aria-hidden', 'true');
      if (encrypted) {
        const lock = document.createElement('span');
        lock.className = 'graph-lock survey-lock';
        lock.title = 'Encrypted';
        status.append(lock);
      }
      if (watched.has(nodeId)) {
        const eye = document.createElement('span');
        eye.className = 'survey-watch-eye';
        eye.title = 'Watched by I.C.E.';
        status.append(eye);
      }
      position.querySelector('.graph-icon')?.append(status);
      badges.push(status);
    }
    marked.push(position);
    points.push(node.point);
  }
  for (const edge of world.querySelectorAll<HTMLElement>('[data-from][data-to]')) {
    if (!known.has(edge.dataset.from ?? '') || !known.has(edge.dataset.to ?? '')) continue;
    edge.dataset.surveyVisible = '';
    edge.toggleAttribute('data-survey-locked', [edge.dataset.from, edge.dataset.to].some((id) =>
      id && surveyNetwork.get(id)?.kind === 'gate' && !gateOpenForIce(id),
    ));
    marked.push(edge);
  }

  const overhead = fitOverheadCamera(points, { x: graph.clientWidth, y: graph.clientHeight });
  const draw = sceneRenderer(graph);
  const controller = new AbortController();
  const transition = new AbortController();
  const inputs = new AbortController();
  const { signal } = controller;
  const trigger = world.querySelector<HTMLButtonElement>('.graph-position--current .graph-enter');
  const animate = () => allowCinematics() || useSmoothTravel();
  const legend = controls.querySelector<HTMLElement>('#survey-legend');
  const legendButton = controls.querySelector<HTMLButtonElement>('[data-survey-legend]');
  function setLegend(open: boolean) {
    if (!legend || !legendButton) return;
    legend.hidden = !open;
    legendButton.setAttribute('aria-expanded', String(open));
    legendButton.textContent = open ? 'Hide legend' : 'Show legend';
  }
  let closing = false;
  pending = controller;
  world.inert = true;
  graph.dataset.surveyOpen = '';
  graph.setAttribute('aria-describedby', 'survey-pan-hint');
  trigger?.setAttribute('aria-expanded', 'true');
  controls.hidden = false;
  graph.focus({ preventScroll: true });

  signal.addEventListener('abort', () => {
    transition.abort();
    inputs.abort();
    for (const element of marked) {
      element.removeAttribute('data-survey-visible');
      element.removeAttribute('data-survey-locked');
    }
    for (const badge of badges) badge.remove();
    world.inert = false;
    delete graph.dataset.surveyOpen;
    graph.removeAttribute('aria-describedby');
    setLegend(false);
    controls.hidden = true;
    trigger?.setAttribute('aria-expanded', 'false');
    if (pending === controller) pending = undefined;
    if (graph.isConnected) draw(start);
  }, { once: true });

  async function close() {
    if (closing || signal.aborted) return;
    closing = true;
    inputs.abort();
    transition.abort();
    const current = renderedCameras.get(graph) ?? overhead;
    if (animate()) {
      await animateCamera(graph, travelDuration, signal, progress => interpolateCamera(current, start, progress));
    }
    if (signal.aborted) return;
    controller.abort();
    trigger?.focus({ preventScroll: true });
  }
  legendButton?.addEventListener('click', () => setLegend(legend?.hidden === true), { signal });
  controls.querySelector('[data-survey-close]')?.addEventListener('click', () => void close(), { signal });
  graph.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (legend && !legend.hidden) {
      setLegend(false);
      legendButton?.focus({ preventScroll: true });
    } else {
      void close();
    }
  }, { signal });

  if (animate()) {
    await animateCamera(graph, smoothTravelDuration, transition.signal, progress => interpolateCamera(start, overhead, progress));
  }
  if (closing || signal.aborted) return;
  draw(overhead);
  bindSurveyPanAndZoom(graph, controls, points, overhead, draw, inputs.signal);
}

function lockGate(id: string) {
  unlockedIcons.delete(id);
  playerLockedGates.add(id);
}

function runControlCommand(command: HTMLElement, graph: HTMLElement) {
  const id = command.dataset.controlTarget;
  const action = command.dataset.controlCommand;
  const status = command.querySelector('.control-status');
  if (!id || !status) return false;

  if (action === 'read') {
    const reader = command.querySelector<HTMLElement>('.control-reader');
    if (!reader) return false;
    if (command.hasAttribute('data-control-encrypted')) {
      const content = unlockedIcons.get(id);
      if (typeof content !== 'string') {
        command.dataset.controlError = '';
        status.textContent = 'Datastore encrypted. Decrypt it at its icon first.';
        return false;
      }
      reader.innerHTML = content;
    }
    command.removeAttribute('data-control-error');
    status.textContent = '';
    reader.hidden = false;
    return true;
  }

  if (action === 'lockGate' || action === 'unlockGate') {
    const open = action === 'unlockGate';
    if (gateOpenForIce(id) === open) {
      status.textContent = open ? 'Gate already unlocked.' : 'Gate already locked.';
      return false;
    }
    if (open) {
      unlockedIcons.set(id, null);
      playerLockedGates.delete(id);
    } else {
      lockGate(id);
    }
    status.textContent = open ? 'Gate unlocked.' : 'Gate locked.';
    return true;
  }

  if (action === 'destroyIce') {
    if (!iceUnits.some(({ spawner }) => spawner === id)) {
      status.textContent = 'No I.C.E. remains at this security link.';
      return false;
    }
    removeIce(graph, id);
    status.textContent = 'I.C.E. destroyed.';
    return true;
  }

  return false;
}

const responseAnimations = new WeakMap<HTMLElement, AbortController>();

function showControlResponse(response: HTMLElement, dialog: HTMLDialogElement) {
  const output = response.querySelector<HTMLElement>('[data-control-output]');
  const announcement = response.querySelector('.control-announcement');
  const message = response.dataset.response;
  if (!output || !announcement || !message) return;

  responseAnimations.get(response)?.abort();
  responseAnimations.delete(response);
  output.hidden = false;
  announcement.textContent = '';

  if (!allowMotion()) {
    output.removeAttribute('data-control-typing');
    output.textContent = message;
    announcement.textContent = message;
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  responseAnimations.set(response, controller);
  output.textContent = '';
  output.dataset.controlTyping = '';
  const characters = Array.from(new Intl.Segmenter().segment(message), ({ segment }) => segment);
  const duration = Math.min(2200, characters.length * 22);
  const finish = () => {
    if (responseAnimations.get(response) !== controller) return;
    responseAnimations.delete(response);
    controller.abort();
    output.removeAttribute('data-control-typing');
    output.textContent = message;
    announcement.textContent = message;
  };

  dialog.addEventListener('close', () => {
    if (!dialog.open) finish();
  }, { signal });
  document.addEventListener('archive-motion-change', finish, { signal });
  void animateFrames(duration, signal, (elapsed) => {
    const length = Math.floor(Math.min(elapsed / duration, 1) * characters.length);
    output.textContent = characters.slice(0, length).join('');
  }).then(finish);
}

async function runControlAction(button: HTMLButtonElement) {
  const page = button.closest<HTMLElement>('main.archive-page');
  const graph = page?.querySelector<HTMLElement>(graphSelector);
  const dialog = button.closest<HTMLDialogElement>('#control-window');
  const action = button.closest('.control-action');
  const results = action?.querySelector<HTMLElement>('.control-results');
  const response = action?.querySelector<HTMLElement>('.control-response');
  if (!page || !graph || !dialog?.open || !results || pending || button.disabled) return;

  const eyeOrigin = readButtonEyePosition(graph.querySelector('.graph-position--current'));
  button.disabled = true;
  try {
    let acted = false;
    for (const command of results.querySelectorAll<HTMLElement>('[data-control-command]')) {
      if (runControlCommand(command, graph)) acted = true;
    }
    if (acted) {
      updateIconAccess(page);
      dialog.close();
      if (!await takeIceAction(graph, undefined, eyeOrigin) || !graph.isConnected) return;
    }

    results.hidden = Boolean(response) && !results.querySelector('[data-control-error], [data-control-command="read"]');
    if (acted) dialog.showModal();
    if (response) showControlResponse(response, dialog);
  } finally {
    button.disabled = false;
    if (dialog.open) button.focus({ preventScroll: true });
  }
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

  const buttonEyeOrigin = readButtonEyePosition(position);
  if (newPassword) playerGatePasswords.set(iconId, newPassword);
  lockGate(iconId);
  if (atGate) gateDepartureId = iconId;
  updateIconAccess(page);
  if (button.hidden) position.querySelector<HTMLElement>('.graph-destination[href]')?.focus({ preventScroll: true });
  const graph = page.querySelector<HTMLElement>(graphSelector);
  if (graph) await takeIceAction(graph, iconId, buttonEyeOrigin);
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

    const buttonEyeOrigin = readButtonEyePosition(graph.querySelector('.graph-position--current'));
    unlockedIcons.set(iconId, content);
    playerLockedGates.delete(iconId);
    form.reset();
    status.textContent = '';
    dialog.removeEventListener('close', cancel);
    dialog.close();
    const reader = updateIconAccess(page);
    if (!await takeIceAction(graph, iconId, buttonEyeOrigin)) return;
    if (reader?.id === 'survey-controls') void showSurvey(graph, reader);
    else if (reader instanceof HTMLDialogElement) void enterDatastore(graph, reader);
    else page.querySelector<HTMLElement>('.graph-destination[href]')?.focus({ preventScroll: true });
  } catch {
    if (!controller.signal.aborted) status.textContent = 'Could not decrypt. Try again.';
  } finally {
    dialog.removeEventListener('close', cancel);
    submit.disabled = false;
  }
}

async function loadArchivePage(url: string, options: RequestInit) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error('Archive page unavailable');

  const result = new DOMParser().parseFromString(await response.text(), 'text/html');
  const page = result.querySelector<HTMLElement>('main.archive-page');
  const graph = page?.querySelector<HTMLElement>(graphSelector);
  if (!page || !graph) throw new Error('Archive graph unavailable');
  return { page, graph, themeRoot: result.documentElement, title: result.title, url: response.url };
}

async function travel(url: string, mode: 'push' | 'pop', target?: HTMLElement) {
  finishDrag();
  pending?.abort();
  const controller = new AbortController();
  pending = controller;

  const page = document.querySelector<HTMLElement>('main.archive-page');
  const graph = page?.querySelector<HTMLElement>(graphSelector);
  page?.querySelector<HTMLDialogElement>('dialog[open]')?.close();
  graph?.setAttribute('aria-busy', 'true');

  try {
    if (!page || !graph) throw new Error('Current archive graph unavailable');
    const start = renderedCameras.get(graph) ?? getCamera(graph);
    const currentId = graph.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
    const approach = mode === 'push' ? currentId : history.state?.approach;

    const destinationUrl = new URL(url, location.href);
    const targetId = destinationUrl.searchParams.get('icon') ?? graph.dataset.startingIcon;
    const edgeTarget = target ?? [...graph.querySelectorAll<HTMLElement>('[data-icon]')].find(
      (icon) => icon.dataset.icon === targetId && icon.querySelector('.graph-destination'),
    );
    let heading = start.heading;
    if (edgeTarget) {
      const edgeAngle = Math.atan2(
        Number(edgeTarget.dataset.worldX) - start.origin.x,
        Number(edgeTarget.dataset.worldY) - start.origin.y,
      );
      destinationUrl.searchParams.set('dir', String(Math.round(edgeAngle * 180 / Math.PI)));
      // On revisits, follow the edge axis with the smaller turn.
      const revisiting = mode === 'pop' || exploredIcons.has(edgeTarget.dataset.icon ?? '');
      const facingOpposite = Math.cos(edgeAngle - start.heading) < 0;
      heading = revisiting && facingOpposite ? edgeAngle + Math.PI : edgeAngle;
    }
    const normalized = Math.atan2(Math.sin(heading), Math.cos(heading));
    const headers = new Headers({ 'X-Archive-Travel': '1', 'X-Archive-Heading': String(normalized) });
    if (typeof approach === 'string') headers.set('X-Archive-Approach', approach);
    const { page: nextPage, graph: nextGraph, themeRoot, title } = await loadArchivePage(destinationUrl.href, {
      signal: controller.signal,
      headers,
    });
    const nextId = nextGraph.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
    const arrival = currentId && nextId && nextId !== currentId
      ? { player: currentId, icon: nextId, event: 'arrival' } as const : undefined;
    const nextIce = arrival
      ? advanceIce(iceNetwork, iceUnits, arrival, gateOpenForIce, playerLockedGates)
      : iceUnits;

    const smoothTravel = useSmoothTravel();
    const animateTravel = smoothTravel || allowCinematics();
    if (animateTravel) {
      const destination = getCamera(nextGraph);
      await animateCamera(
        graph,
        smoothTravel ? smoothTravelDuration : travelDuration,
        controller.signal,
        (progress) => interpolateCamera(start, destination, progress),
        nextIce,
        smoothTravel ? (progress) => progress ** 3 * (10 + progress * (-15 + 6 * progress)) : undefined,
      );
    }
    if (controller.signal.aborted) return;

    if (mode === 'push') history.pushState({ archiveTravel: archiveRun, approach }, '', destinationUrl);
    else history.replaceState(history.state, '', destinationUrl);
    if (gateDepartureId && nextId !== gateDepartureId) {
      gateDepartureId = undefined;
    }
    if (arrival) commitIceTurn(nextIce, arrival);
    if (unlockedIcons.size || gateDepartureId) updateIconAccess(nextPage);
    const eyeColors = animateTravel ? readWatchEyeColors(graph) : undefined;
    applyArchiveTheme(themeRoot);
    page.replaceWith(nextPage);
    observeGraph(nextGraph, eyeColors);
    document.title = title;
    nextPage.querySelector<HTMLElement>('#icon-title')?.focus({ preventScroll: true });
    if (nextId) await checkIceIntercept(nextGraph, nextId);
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
  if (pending || !(event.target instanceof Element) || event.target.closest('.graph-ice-tallies')) return;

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
    || !(event.target instanceof Element) || event.target.closest('.graph-ice-tallies')
    || !['ArrowLeft', 'ArrowRight'].includes(event.key)
  ) return;

  const graph = event.target.closest<HTMLElement>(graphSelector);
  if (!graph) return;

  event.preventDefault();
  const camera = renderedCameras.get(graph) ?? getCamera(graph);
  const turn = event.key === 'ArrowLeft' ? -Math.PI / 12 : Math.PI / 12;
  sceneRenderer(graph)({ ...camera, heading: camera.heading + turn });
});

function initializeArchive(graph: HTMLElement) {
  unlockedIcons.clear();
  playerGatePasswords.clear();
  playerLockedGates.clear();
  exploredIcons.clear();
  revealedIcons.clear();
  gateDepartureId = undefined;
  iceIntercepted = false;
  detectingIce = [];
  iceAlert = undefined;
  clearTimeout(containmentNotice);
  containmentNotice = undefined;

  iceNetwork = readIceNetwork(graph);
  iceUnits = spawnIce(iceNetwork);
  const startingId = graph.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
  if (startingId) {
    const turn = { player: startingId, icon: startingId, event: 'arrival' } as const;
    commitIceTurn(advanceIce(iceNetwork, iceUnits, turn, gateOpenForIce, playerLockedGates), turn);
  }
  observeGraph(graph);
  return startingId;
}

async function startArchive() {
  const graph = document.querySelector<HTMLElement>(graphSelector);
  if (!graph) return;

  const page = graph.closest('main');
  try {
    history.replaceState({ archiveTravel: archiveRun }, '');
    const startingId = initializeArchive(graph);
    if (startingId && interceptingIce(startingId).length) {
      return checkIceIntercept(graph, startingId);
    }
    playArchiveEntry();
  } finally {
    page?.removeAttribute('data-archive-entry-pending');
  }
}
document.addEventListener('archive-motion-change', () => {
  const graph = document.querySelector<HTMLElement>(graphSelector);
  if (!graph) return;
  portalScene?.stop();
  portalScene = watchArchivePortals(graph, renderedCameras.get(graph) ?? getCamera(graph));
});
void startArchive();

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
  if (disconnect) {
    const confirmation = document.querySelector<HTMLDialogElement>('#archive-jack-out');
    if (!confirmation) return;
    event.preventDefault();
    if (confirmation.open) return;

    confirmation.returnValue = '';
    confirmation.addEventListener('close', () => {
      if (confirmation.returnValue !== 'jack-out') return;
      pending?.abort();
      if (!playArchiveExit(disconnect.href)) location.assign(disconnect.href);
    }, { once: true });
    confirmation.showModal();
    return;
  }

  const lock = event.target.closest<HTMLButtonElement>('.graph-gate-lock');
  if (lock) {
    void confirmGateLock(lock);
    return;
  }

  const portal = event.target.closest<HTMLButtonElement>('[data-portal-destination]');
  if (portal) {
    void descendPortal(portal);
    return;
  }

  const control = event.target.closest<HTMLButtonElement>('[data-control-run]');
  if (control) {
    void runControlAction(control);
    return;
  }

  const enter = event.target.closest<HTMLButtonElement>('.graph-enter');
  if (enter) {
    const graph = enter.closest<HTMLElement>(graphSelector);
    const controls = enter.getAttribute('aria-controls');
    const page = enter.closest('main');
    const panel = controls ? page?.querySelector<HTMLElement>(`#${controls}`) : null;
    if (!graph || !panel || pending || enter.disabled) return;
    const dialog = panel instanceof HTMLDialogElement ? panel : undefined;
    if (dialog?.open) return;
    if (enter.matches('.graph-decrypt') || dialog?.id === 'control-window') dialog?.showModal();
    else {
      enter.disabled = true;
      void takeIceAction(graph).finally(() => { enter.disabled = false; }).then((safe) => {
        if (!safe || !graph.isConnected) return;
        if (panel.id === 'survey-controls') void showSurvey(graph, panel);
        else if (dialog) void enterDatastore(graph, dialog);
      });
    }
    return;
  }

  const link = event.target.closest<HTMLAnchorElement>('.graph-destination[href]');
  if (!link || link.target || link.origin !== location.origin) return;

  const graph = link.closest(graphSelector);
  const currentId = graph?.querySelector<HTMLElement>('.graph-position--current')?.dataset.icon;
  const target = link.closest<HTMLElement>('[data-icon]');
  if (!currentId || !target?.dataset.icon) return;

  event.preventDefault();
  if (pending) return;

  void travel(link.href, 'push', target);
});

let popSequence = 0;
window.addEventListener('popstate', async (event) => {
  const sequence = ++popSequence;
  if (encounter) await encounter;
  if (sequence !== popSequence) return;
  if (iceIntercepted) {
    location.replace('/');
    return;
  }
  document.querySelector<HTMLDialogElement>('.archive-exit[open], #archive-jack-out[open]')?.close();
  if (event.state?.archiveTravel === archiveRun) {
    void travel(location.href, 'pop');
  } else if (event.state?.archiveTravel) {
    location.reload();
  }
});
