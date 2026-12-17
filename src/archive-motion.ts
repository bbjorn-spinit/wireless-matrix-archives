const storageKey = 'archive-motion';
const levels = ['off', 'reduced', 'smooth', 'full'] as const;
type MotionLevel = typeof levels[number];

function isMotionLevel(value: string | null): value is MotionLevel {
  return levels.some(level => level === value);
}

function defaultMotion(): MotionLevel {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'full';
}

export function initializeMotion(): MotionLevel {
  let level: string | null = null;
  try {
    level = localStorage.getItem(storageKey);
  } catch {
    // The browser may restrict access to storage.
  }
  const motion = isMotionLevel(level) ? level : defaultMotion();
  document.documentElement.dataset.archiveMotion = motion;
  return motion;
}

export function saveMotion(level: string) {
  if (!isMotionLevel(level)) return;
  document.documentElement.dataset.archiveMotion = level;
  try {
    localStorage.setItem(storageKey, level);
  } catch {
    // The setting can still apply on the current page.
  }
}

export function allowMotion() {
  return document.documentElement.dataset.archiveMotion !== 'off';
}

export function allowCinematics() {
  return document.documentElement.dataset.archiveMotion === 'full';
}

export function useSmoothTravel() {
  return document.documentElement.dataset.archiveMotion === 'smooth';
}
