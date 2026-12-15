const shutdownDuration = 5200;

export function playArchiveExit(destination: string) {
  const dialog = document.querySelector<HTMLDialogElement>('.archive-exit');
  if (!dialog || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (dialog.open) return true;

  const controller = new AbortController();
  const { signal } = controller;
  let leaving = false;
  const leave = () => {
    if (leaving || !dialog.open) return;
    leaving = true;
    clearTimeout(timer);
    location.assign(destination);
  };
  const timer = window.setTimeout(leave, shutdownDuration);
  const cleanup = () => {
    clearTimeout(timer);
    controller.abort();
  };

  dialog.addEventListener('submit', (event) => {
    event.preventDefault();
    leave();
  }, { signal });
  dialog.addEventListener('close', cleanup, { once: true, signal });
  window.addEventListener('pagehide', () => {
    dialog.close();
    cleanup();
  }, { once: true, signal });
  dialog.showModal();
  return true;
}
