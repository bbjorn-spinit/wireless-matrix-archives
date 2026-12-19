import { allowCinematics } from '../options/archive-motion.ts';

const shutdownDuration = 5200;

function showBlackIceWarning(dialog: HTMLDialogElement) {
  const messages = ['> BIOFEEDBACK FILTER', '> DUMPSHOCK', '> NEUROLOGICAL TRAUMA RISK'];
  const results = ['[BREACHED]', '[IMMINENT]', '[HIGH]'];
  dialog.querySelectorAll('[data-exit-line]').forEach((line, index) => {
    line.textContent = messages[index];
  });
  dialog.querySelectorAll('[data-exit-result]').forEach((result, index) => {
    result.textContent = results[index];
  });
  const offline = dialog.querySelector('.archive-exit-offline');
  if (offline) offline.textContent = 'BIOMETRIC FEED LOST // LINK OFFLINE';
}

export function playArchiveExit(destination: string, interceptor?: 'black' | 'white') {
  const dialog = document.querySelector<HTMLDialogElement>('.archive-exit');
  const blackIce = interceptor === 'black';
  const animate = allowCinematics();
  if (!dialog || (!blackIce && !animate)) return false;
  if (dialog.open) return true;

  const command = dialog.querySelector('.archive-exit-command');
  if (command) {
    command.textContent = blackIce ? 'BLACK I.C.E. INTERCEPT // FORCED JACK-OUT'
      : interceptor ? 'I.C.E. INTERCEPT // FORCED JACK-OUT' : 'C:\\MATRIX> JACKOUT.EXE';
  }
  dialog.toggleAttribute('data-black-ice', blackIce);
  dialog.toggleAttribute('data-static', !animate);
  if (blackIce) showBlackIceWarning(dialog);
  dialog.setAttribute('aria-label', blackIce
    ? 'Black I.C.E. forced jack-out. Dumpshock imminent. High risk of neurological trauma.'
    : interceptor ? 'I.C.E. intercepted you. Disconnecting.' : 'Disconnecting from archive');
  const controller = new AbortController();
  const { signal } = controller;
  let leaving = false;
  const leave = () => {
    if (leaving || !dialog.open) return;
    leaving = true;
    clearTimeout(timer);
    if (interceptor) location.replace(destination);
    else location.assign(destination);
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
  if (interceptor) dialog.addEventListener('cancel', (event) => event.preventDefault(), { signal });
  window.addEventListener('pagehide', () => {
    dialog.close();
    cleanup();
  }, { once: true, signal });
  dialog.showModal();
  return true;
}
