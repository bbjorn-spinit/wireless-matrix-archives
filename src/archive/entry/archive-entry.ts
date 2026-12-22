import { readArchiveColors } from '../archive-theme.ts';
import { allowCinematics, useSmoothTravel } from '../options/archive-motion.ts';
const bootDuration = 12200;
const progressStart = 800;
const progressEnd = 10700;
const progressFadeDuration = 360;
const jumpDuration = 1500;
const revealDuration = 650;

export function createJumpRenderer(canvas: HTMLCanvasElement, initialTwist = 0) {
  const context = canvas.getContext('2d');
  if (!context) return;

  const starColors = readArchiveColors(canvas, ['--archive-jump-star-one', '--archive-jump-star-two', '--archive-jump-star-three']);

  const stars = Array.from({ length: 160 }, (_, index) => {
    const angle = Math.random() * Math.PI * 2;
    return {
      angle,
      radius: 0.12 + Math.random() * 0.88,
      phase: Math.random(),
      color: starColors[index % starColors.length],
    };
  });

  return (elapsed: number, centerYRatio = 0.5) => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';

    const centerX = width / 2;
    const centerY = height * centerYRatio;
    const radius = Math.hypot(width, height) * 0.12;
    const progress = Math.min(elapsed, 1);
    const distance = progress * 0.18 + progress ** 3 * 1.65
      + Math.max(0, elapsed - 1) * 5.13;
    const twist = initialTwist * (1 - progress) ** 2;
    const trail = 0.01 + progress ** 2 * 0.27 + twist * 0.12;
    for (const star of stars) {
      const depth = 1.06 - (star.phase + distance) % 1;
      const brightness = Math.min(1, (1.06 - depth) * 1.2);
      context.globalAlpha = brightness * Math.min(progress / 0.4, 1);
      context.lineWidth = 0.6 + brightness * 1.65;
      context.strokeStyle = star.color;
      context.beginPath();
      const pointAt = (distance: number) => {
        const angle = star.angle - twist * Math.log(distance);
        const length = radius * star.radius / distance;
        return { x: centerX + Math.cos(angle) * length, y: centerY + Math.sin(angle) * length };
      };
      const head = pointAt(depth);
      const tailDepth = depth + trail;
      const tail = pointAt(tailDepth);
      context.moveTo(tail.x, tail.y);
      if (twist > 0) {
        const middle = pointAt(2 * depth * tailDepth / (depth + tailDepth));
        context.quadraticCurveTo(
          2 * middle.x - (head.x + tail.x) / 2,
          2 * middle.y - (head.y + tail.y) / 2,
          head.x,
          head.y,
        );
      } else {
        context.lineTo(head.x, head.y);
      }
      context.stroke();
    }
  };
}

export function playArchiveEntry() {
  const dialog = document.querySelector<HTMLDialogElement>('.archive-entry');
  if (!dialog) return;

  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const cinematic = allowCinematics();
  if ((navigation && navigation.type !== 'navigate') || (!cinematic && !useSmoothTravel())) {
    dialog.remove();
    return;
  }

  const progress = dialog.querySelector<HTMLElement>('.archive-entry-progress');
  const blocks = progress?.querySelectorAll('span') ?? [];
  const canvas = dialog.querySelector('canvas');
  const drawJump = cinematic && canvas ? createJumpRenderer(canvas) : undefined;
  const jumpEnd = cinematic ? bootDuration + jumpDuration : bootDuration;
  const start = performance.now();
  let frameId: number;
  let litBlocks = 0;

  const frame = (now: number) => {
    if (!dialog.open) return;
    const elapsed = now - start;
    if (elapsed < bootDuration) {
      const completed = Math.min(1, Math.max(0, (elapsed - progressStart) / (progressEnd - progressStart)));
      const target = Math.floor(completed * blocks.length);
      for (; litBlocks < target; litBlocks += 1) blocks[litBlocks].setAttribute('data-lit', '');
      if (progress && elapsed >= bootDuration - progressFadeDuration) {
        progress.style.opacity = String((bootDuration - elapsed) / progressFadeDuration);
      }
      frameId = requestAnimationFrame(frame);
      return;
    }
    if (!dialog.dataset.phase && progress) progress.style.opacity = '0';
    const phase = cinematic ? (elapsed < jumpEnd ? 'jump' : 'reveal') : 'text-reveal';
    if (dialog.dataset.phase !== phase) dialog.dataset.phase = phase;
    if (elapsed >= jumpEnd + revealDuration) {
      dialog.close();
      return;
    }
    drawJump?.((elapsed - bootDuration) / jumpDuration);
    frameId = requestAnimationFrame(frame);
  };

  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frameId);
    dialog.remove();
    document.querySelector<HTMLElement>('#icon-title')?.focus({ preventScroll: true });
  }, { once: true });
  dialog.showModal();
  frameId = requestAnimationFrame(frame);
}
