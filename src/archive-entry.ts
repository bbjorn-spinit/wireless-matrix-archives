const bootDuration = 12200;
const jumpDuration = 1500;
const revealDuration = 650;

const starColors = ['#b2f6ff', '#d2bcff', '#ef92f4'];

function createJumpRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d');
  if (!context) return;

  const stars = Array.from({ length: 160 }, (_, index) => {
    const angle = Math.random() * Math.PI * 2;
    return {
      x: Math.cos(angle),
      y: Math.sin(angle),
      radius: 0.12 + Math.random() * 0.88,
      phase: Math.random(),
      color: starColors[index % starColors.length],
    };
  });

  return (elapsed: number) => {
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
    const centerY = height / 2;
    const radius = Math.hypot(width, height) * 0.12;
    const progress = Math.min(elapsed, 1);
    const distance = elapsed * 0.18 + elapsed ** 3 * 1.65;
    const trail = 0.01 + progress ** 2 * 0.27;
    for (const star of stars) {
      const depth = 1.06 - (star.phase + distance) % 1;
      const head = radius * star.radius / depth;
      const tail = radius * star.radius / (depth + trail);
      const brightness = Math.min(1, (1.06 - depth) * 1.2);
      context.globalAlpha = brightness * Math.min(progress / 0.4, 1);
      context.lineWidth = 0.6 + brightness * 1.65;
      context.strokeStyle = star.color;
      context.beginPath();
      context.moveTo(centerX + star.x * tail, centerY + star.y * tail);
      context.lineTo(centerX + star.x * head, centerY + star.y * head);
      context.stroke();
    }
  };
}

export function playArchiveEntry() {
  const dialog = document.querySelector<HTMLDialogElement>('.archive-entry');
  if (!dialog) return;

  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  if ((navigation && navigation.type !== 'navigate') || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dialog.remove();
    return;
  }

  const canvas = dialog.querySelector('canvas');
  const drawJump = canvas ? createJumpRenderer(canvas) : undefined;
  const jumpEnd = bootDuration + jumpDuration;
  const start = performance.now();
  let frameId: number;

  const frame = (now: number) => {
    if (!dialog.open) return;
    const elapsed = now - start;
    if (elapsed < bootDuration) {
      frameId = requestAnimationFrame(frame);
      return;
    }
    const phase = elapsed < jumpEnd ? 'jump' : 'reveal';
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
