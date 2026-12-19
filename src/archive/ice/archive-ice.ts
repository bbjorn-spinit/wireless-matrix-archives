import { allowMotion } from '../options/archive-motion.ts';
import { iconProperties, projectIcon, type ArchiveCamera, type GraphPoint } from '../archive-camera.ts';

import type { IceDifficulty } from '../ice-combat/archive-ice-combat.ts';

type WatchedIcon = { id: string; arrival: number; interaction: number };
type IceNode = {
  id: string;
  point: GraphPoint;
  neighbors: string[];
  gate: boolean;
  spawner: { title: string | null; watched: WatchedIcon[]; type: string | null; difficulty: string | null } | null;
};

export type IceUnit = {
  spawner: string;
  at: string;
  type: 'black' | 'white';
  difficulty: IceDifficulty;
  status: 'idle' | 'pursuing' | 'contained';
  tally: number;
};
export type IceNetwork = Map<string, IceNode>;
type GateAccess = (id: string) => boolean;
type IceTurn = { player: string; icon: string; event: 'arrival' | 'interaction' };
export type IceAlert = Pick<IceTurn, 'icon' | 'event'>;

export function readIceNetwork(graph: HTMLElement): IceNetwork {
  if (!graph.dataset.iceNetwork) return new Map();
  const nodes = JSON.parse(graph.dataset.iceNetwork) as IceNode[];
  return new Map(nodes.map((node) => [node.id, node]));
}

export function spawnIce(network: IceNetwork): IceUnit[] {
  return [...network.values()].flatMap(({ id, spawner }) => {
    if (!spawner) return [];
    const { type, difficulty } = spawner;
    return [{
      spawner: id,
      at: id,
      status: 'idle',
      tally: 0,
      type: type === 'white' ? 'white' : 'black',
      difficulty: difficulty === 'medium' || difficulty === 'hard' ? difficulty : 'easy',
    }];
  });
}

function nextHop(network: IceNetwork, from: string, target: string, gateOpen: GateAccess) {
  if (from === target) return from;
  if (network.get(from)?.gate && !gateOpen(from)) return undefined;
  const visited = new Set([from]);
  const queue = [{ id: from, first: from }];
  for (const { id, first } of queue) {
    for (const neighbor of network.get(id)?.neighbors ?? []) {
      if (visited.has(neighbor) || (network.get(neighbor)?.gate && !gateOpen(neighbor))) continue;
      const step = id === from ? neighbor : first;
      if (neighbor === target) return step;
      visited.add(neighbor);
      queue.push({ id: neighbor, first: step });
    }
  }
}

export function advanceIce(
  network: IceNetwork, units: IceUnit[], turn: IceTurn, gateOpen: GateAccess, playerLockedGates: ReadonlySet<string>,
): IceUnit[] {
  const { player, icon, event } = turn;
  const destination = event === 'arrival' ? icon : player;
  const ignorePlayerLocks = (id: string) => playerLockedGates.has(id) || gateOpen(id);
  return units.map((unit) => {
    if (unit.status === 'pursuing') {
      // The player can leave a gate they just locked. Check containment once they pick a side.
      if (playerLockedGates.size && !playerLockedGates.has(destination)
        && nextHop(network, unit.at, destination, gateOpen) === undefined
        && nextHop(network, unit.at, destination, ignorePlayerLocks) !== undefined) {
        return { ...unit, status: 'contained', tally: 0 };
      }
      if (unit.at === destination) return unit;
      return { ...unit, at: nextHop(network, unit.at, player, gateOpen) ?? unit.at };
    }
    const increase = network.get(unit.spawner)?.spawner?.watched.find(({ id }) => id === icon)?.[event] ?? 0;
    if (increase <= 0) return unit;
    if (unit.status === 'contained' && nextHop(network, unit.at, destination, gateOpen) === undefined) return unit;
    const tally = Math.min(100, unit.tally + increase);
    return { ...unit, tally, status: tally >= 100 ? 'pursuing' : 'idle' };
  });
}

const markersByGraph = new WeakMap<HTMLElement, Map<string, HTMLElement>>();
const pursuitLabel = 'I.C.E. PURSUIT';

export function drawIce(
  graph: HTMLElement, network: IceNetwork, units: IceUnit[], camera: ArchiveCamera,
  destination = units, progress = 0,
) {
  const world = graph.querySelector('.graph-world');
  if (!world) return;

  let markers = markersByGraph.get(graph);
  if (!markers) {
    markers = new Map();
    markersByGraph.set(graph, markers);
  }
  const activeSpawners = new Set(units.map(({ spawner }) => spawner));
  for (const [spawner, marker] of markers) {
    if (activeSpawners.has(spawner)) continue;
    marker.remove();
    markers.delete(spawner);
  }
  for (const [index, unit] of units.entries()) {
    const next = destination[index] ?? unit;
    const start = network.get(unit.at)?.point;
    const end = network.get(next.at)?.point ?? start;
    if (!start || !end) continue;

    let marker = markers.get(unit.spawner);
    if (!marker) {
      const variant = unit.type === 'black' ? 'black' : unit.difficulty;
      marker = document.createElement('div');
      marker.className = `graph-position graph-ice graph-ice--${variant}`;
      marker.setAttribute('aria-hidden', 'true');
      const rotor = unit.type === 'black' ? '<span class="graph-ice-rotor"></span>' : '';
      marker.innerHTML = `<div class="graph-icon"><span class="graph-ice-symbol">${rotor}</span></div>`;
      world.append(marker);
      markers.set(unit.spawner, marker);
    }
    const pursuing = unit.status === 'pursuing';
    if (marker.classList.contains('graph-ice--pursuing') && unit.status === 'contained') {
      marker.classList.add('graph-ice--contained');
    }
    marker.classList.toggle('graph-ice--pursuing', pursuing);
    if (!pursuing) marker.classList.remove('graph-ice--detecting');
    if (unit.status !== 'contained') marker.classList.remove('graph-ice--contained');
    const point = {
      x: start.x + (end.x - start.x) * progress,
      y: start.y + (end.y - start.y) * progress,
    };
    const projected = projectIcon(point, camera);
    marker.style.visibility = projected.visible ? 'visible' : 'hidden';
    for (const [name, value] of Object.entries(iconProperties(projected))) {
      marker.style.setProperty(name, value);
    }
  }
}

export function animateIceDetection(graph: HTMLElement, spawners: string[]) {
  const markers = markersByGraph.get(graph);
  let firstDetection: HTMLElement | undefined;
  for (const id of spawners) {
    const marker = markers?.get(id);
    if (!marker || marker.classList.contains('graph-ice--detecting')) continue;
    marker.classList.add('graph-ice--detecting');
    firstDetection ??= marker;
  }

  const status = graph.querySelector('.graph-ice-status');
  if (!firstDetection || !status || status.classList.contains('graph-ice-status--pursuit') || !allowMotion()) return;
  const marker = firstDetection;
  const colorChange = marker.getAnimations().find(animation =>
    'animationName' in animation && animation.animationName === 'ice-alert-color',
  );
  if (!colorChange) return;

  marker.setAttribute('data-ice-alert-pending', '');
  const revealPursuit = () => {
    marker.removeAttribute('data-ice-alert-pending');
    if (status.classList.contains('graph-ice-status--pursuit')) status.textContent = pursuitLabel;
  };
  void colorChange.finished.then(revealPursuit, revealPursuit);
}

export function readWatchEyeColors(graph: HTMLElement) {
  const colors = new Map<string, string>();
  for (const icon of graph.querySelectorAll<HTMLElement>('[data-ice-watched]:not([data-ice-watch-ended])')) {
    const eye = icon.querySelector('.graph-label');
    if (!icon.dataset.icon || !eye) continue;
    const color = getComputedStyle(eye).getPropertyValue('--watch-eye-color').trim();
    if (color) colors.set(icon.dataset.icon, color);
  }
  return colors;
}

export function restoreWatchEyeColors(graph: HTMLElement, colors: ReadonlyMap<string, string>) {
  for (const icon of graph.querySelectorAll<HTMLElement>('[data-ice-watched]')) {
    const color = colors.get(icon.dataset.icon ?? '');
    if (color) icon.style.setProperty('--watch-eye-from', color);
  }
}

export function readButtonEyePosition(icon: Element | null) {
  if (!icon?.matches('[data-ice-watch-interaction]:not([data-ice-watch-arrival])')
    || !allowMotion()) return;
  const buttonEye = icon.querySelector('.graph-action-eye');
  if (!buttonEye) return;
  const bounds = buttonEye.getBoundingClientRect();
  if (bounds.width > 0) return bounds;
}

function liftWatchEye(eye: HTMLElement, from: DOMRect) {
  const to = eye.getBoundingClientRect();
  if (!to.width) return;
  // The graph scales icons in perspective, while animation offsets use local CSS pixels.
  const projectedScale = to.width / Number.parseFloat(getComputedStyle(eye).width);
  const x = (from.left + from.width / 2 - to.left - to.width / 2) / projectedScale;
  const y = (from.top + from.height / 2 - to.top - to.height / 2) / projectedScale;
  eye.animate([
    { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})` },
    { transform: 'translate(0, 0) scale(1)' },
  ], { duration: 360, easing: 'ease-out' });
}

function holdActionDuringAlert(button: HTMLButtonElement, eye: HTMLElement) {
  if (!allowMotion() || button.disabled || eye.checkVisibility?.() === false) return;

  button.disabled = true;
  button.setAttribute('data-ice-alert-wait', '');
  const release = (event: AnimationEvent) => {
    if (event.animationName !== 'ice-eye-exclamation') return;
    button.disabled = false;
    button.removeAttribute('data-ice-alert-wait');
    eye.removeEventListener('animationend', release);
    eye.removeEventListener('animationcancel', release);
  };
  eye.addEventListener('animationend', release);
  eye.addEventListener('animationcancel', release);
}

export function activeWatchRules(network: IceNetwork, units: IceUnit[]) {
  return units
    .filter(({ status }) => status !== 'pursuing')
    .flatMap(({ spawner }) => network.get(spawner)?.spawner?.watched ?? []);
}

export function showIceIntent(
  graph: HTMLElement, network: IceNetwork, units: IceUnit[], player: string, gateOpen: GateAccess,
  alert: IceAlert | undefined, showContained: boolean, buttonEyeOrigin?: DOMRect,
) {
  const status = graph.querySelector('.graph-ice-status');
  const rules = activeWatchRules(network, units);
  const arrivals = new Set(rules.filter(({ arrival }) => arrival > 0).map(({ id }) => id));
  const interactions = new Set(rules.filter(({ interaction }) => interaction > 0).map(({ id }) => id));
  for (const icon of graph.querySelectorAll<HTMLElement>('[data-ice-watched]')) {
    const id = icon.dataset.icon ?? '';
    const onArrival = arrivals.has(id);
    const onInteraction = interactions.has(id);
    const alerted = alert?.icon === id;
    const newAlert = alerted && !icon.hasAttribute('data-ice-watch-alert');
    const arrivalAlert = newAlert && alert.event === 'arrival' && id === player;
    const eyeOrigin = alerted && !icon.matches('[data-ice-watch-alert], [data-ice-watch-arrival]')
      ? buttonEyeOrigin ?? readButtonEyePosition(icon) : undefined;
    const label = icon.querySelector('.graph-label');
    let eye = label?.querySelector<HTMLElement>('.graph-watch-eye');
    if (!eye && label && (onArrival || alerted)) {
      eye = graph.ownerDocument.createElement('span');
      eye.className = 'graph-watch-eye';
      eye.setAttribute('aria-hidden', 'true');
      label.prepend(eye);
    }
    icon.toggleAttribute('data-ice-watch-alert', alerted);
    icon.toggleAttribute('data-ice-watch-arrival', onArrival);
    icon.toggleAttribute('data-ice-watch-interaction', onInteraction);
    icon.toggleAttribute('data-ice-watch-ended', !onArrival && !onInteraction && !alerted);
    if (eye && eyeOrigin) liftWatchEye(eye, eyeOrigin);
    if (alerted) icon.setAttribute('aria-description', 'I.C.E. alerted');
    else if (onArrival && onInteraction) icon.setAttribute('aria-description', 'Arrival and interactions watched by I.C.E.');
    else if (onArrival) icon.setAttribute('aria-description', 'Arrival watched by I.C.E.');
    else if (onInteraction) icon.setAttribute('aria-description', 'Interactions watched by I.C.E.');
    else icon.removeAttribute('aria-description');

    const action = icon.querySelector<HTMLButtonElement>('.graph-enter, .graph-gate-lock');
    if (arrivalAlert && action && eye) holdActionDuringAlert(action, eye);
    if (onInteraction) action?.setAttribute('aria-description', 'Watched by I.C.E.');
    else action?.removeAttribute('aria-description');
  }

  const routes = units.filter(({ status }) => status === 'pursuing')
    .map(({ at }) => [at, nextHop(network, at, player, gateOpen)]);
  for (const edge of graph.querySelectorAll<HTMLElement>('[data-from][data-to]')) {
    const { from, to } = edge.dataset;
    edge.classList.toggle('graph-connection--ice', routes.some(([a, b]) =>
      b !== undefined && a !== b && ((a === from && b === to) || (a === to && b === from)),
    ));
  }
  if (status) {
    const pursuing = routes.length > 0;
    const pendingAlert = graph.querySelector('[data-ice-alert-pending]');
    const label = pursuing ? (pendingAlert ? '' : pursuitLabel) : showContained ? 'I.C.E. CONTAINED' : '';
    if (status.textContent !== label) status.textContent = label;
    status.classList.toggle('graph-ice-status--pursuit', pursuing);
    status.classList.toggle('graph-ice-status--alerted', pursuing && alert !== undefined);
  }
  showSecurityTallies(graph, network, units);
}

function showSecurityTallies(graph: HTMLElement, network: IceNetwork, units: IceUnit[]) {
  const panel = graph.querySelector<HTMLElement>('.graph-ice-readouts');
  const list = panel?.querySelector('.graph-ice-tallies');
  if (!panel || !list) return;

  const visibleUnits = units.filter(({ status, tally }) => tally > 0 || status === 'contained');
  const previous = [...list.children];
  const rows = visibleUnits.map((unit, index) => {
    const name = network.get(unit.spawner)?.spawner?.title?.trim() || 'I.C.E. Spawner';
    const action = { idle: '', pursuing: ' · Pursuit', contained: ' · Contained' }[unit.status];
    const value = `${unit.tally}%${action}`;
    const existing = previous[index];
    if (existing?.firstElementChild?.textContent === name && existing.lastElementChild?.textContent === value) {
      return existing;
    }
    const row = list.ownerDocument.createElement('li');
    row.dataset.iceStatus = unit.status;
    const title = list.ownerDocument.createElement('span');
    const tally = list.ownerDocument.createElement('span');
    title.textContent = name;
    tally.textContent = value;
    row.append(title, tally);
    return row;
  });

  panel.hidden = rows.length === 0;
  if (rows.length !== previous.length || rows.some((row, index) => row !== previous[index])) {
    list.replaceChildren(...rows);
  }
}
