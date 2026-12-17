import { initializeMotion, saveMotion } from './archive-motion.ts';

const dialog = document.querySelector<HTMLDialogElement>('#archive-options');
const options = document.querySelector<HTMLFieldSetElement>('#archive-animation-options');
function applySelection() {
  const level = initializeMotion();
  const selected = options?.querySelector<HTMLInputElement>(`input[value="${level}"]`);
  if (selected) selected.checked = true;
}
applySelection();
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  const previous = document.documentElement.dataset.archiveMotion;
  applySelection();
  if (document.documentElement.dataset.archiveMotion !== previous) {
    document.dispatchEvent(new Event('archive-motion-change'));
  }
});
options?.addEventListener('change', ({ target }) => {
  if (target instanceof HTMLInputElement && target.checked) {
    saveMotion(target.value);
    document.dispatchEvent(new Event('archive-motion-change'));
  }
});

document.addEventListener('click', ({ target }) => {
  if (!(target instanceof Element) || !target.closest('.archive-options-trigger') || !dialog || dialog.open) return;
  dialog.showModal();
  options?.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });
});

dialog?.addEventListener('close', () => {
  document.querySelector<HTMLButtonElement>('.archive-options-trigger')?.focus({ preventScroll: true });
});
