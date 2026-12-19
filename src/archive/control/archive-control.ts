export const controlActions = [
  { title: 'Remote read', value: 'read', targetKind: 'datastore' },
  { title: 'Unlock gate', value: 'unlockGate', targetKind: 'gate' },
  { title: 'Lock gate', value: 'lockGate', targetKind: 'gate' },
  { title: 'Destroy I.C.E.', value: 'destroyIce', targetKind: 'iceSpawner' },
] as const;

export const controlArtwork = `<svg class="graph-control-art" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
  <rect x="4" y="8" width="32" height="24"/>
  <path d="M11 14 L17 20 L11 26 M21 26 H29" fill="none"/>
</svg>`;
