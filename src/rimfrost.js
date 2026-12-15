export const nodes = [
  { id: 'relay', title: 'Relay', x: 19, y: 62, description: 'The old Erika relay is still powered. Open it to restore the route to the Vault.' },
  { id: 'archive', title: 'Archive', x: 45, y: 22, description: 'The migration records survived. Someone filed a handwritten route map with the shutdown paperwork.' },
  { id: 'vault', title: 'Vault', x: 80, y: 58, description: 'The sealed backup responds to the relay’s original access signal.' },
];

export const links = [
  { from: 'relay', to: 'archive' },
  { from: 'relay', to: 'vault', requires: 'relay' },
  { from: 'archive', to: 'vault', requires: 'relay' },
];

export const sampleArtifact = {
  title: 'Migration sign-off',
  body: 'RIMFROST marked offline. A note in the margin reads: Leave the old relay powered. Hralf knows the way back.',
};
