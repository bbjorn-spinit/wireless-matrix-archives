export type IceDifficulty = 'easy' | 'medium' | 'hard';

// Each program beats the one immediately before it, wrapping at the ends.
export const icePrograms = ['Hack', 'Stealth', 'Analyze'] as const;
type Move = typeof icePrograms[number];
type Integrity = { decker: number; ice: number };

const startingIntegrity: Record<IceDifficulty, Integrity> = {
  easy: { decker: 3, ice: 1 },
  medium: { decker: 2, ice: 2 },
  hard: { decker: 1, ice: 3 },
};

export function playIceRound(integrity: Integrity, player: Move, ice: Move) {
  const difference = (icePrograms.indexOf(player) - icePrograms.indexOf(ice) + icePrograms.length) % icePrograms.length;
  const round: 'tie' | 'win' | 'loss' = difference === 0 ? 'tie' : difference === 1 ? 'win' : 'loss';
  const next = {
    decker: integrity.decker - Number(round !== 'win'),
    ice: integrity.ice - Number(round !== 'loss'),
  };
  const result: 'won' | 'lost' | null = next.decker === 0 ? 'lost' : next.ice === 0 ? 'won' : null;
  return { integrity: next, round, result };
}

export function fightWhiteIce(dialog: HTMLDialogElement, difficulty: IceDifficulty) {
  const feedback = dialog.querySelector('.ice-combat-feedback')!;
  const panels = {
    decker: dialog.querySelector<HTMLElement>('[data-integrity="decker"]')!,
    ice: dialog.querySelector<HTMLElement>('[data-integrity="ice"]')!,
  };
  const choices = dialog.querySelector<HTMLElement>('.ice-combat-choices')!;
  const finish = dialog.querySelector<HTMLButtonElement>('.ice-combat-finish')!;
  const firstMove = choices.querySelector<HTMLButtonElement>('button')!;
  const maximum = startingIntegrity[difficulty];
  const controller = new AbortController();
  const { signal } = controller;

  let integrity: Integrity = { decker: maximum.decker, ice: maximum.ice };
  let result: 'won' | 'lost' | null = null;
  let disconnectTimer: ReturnType<typeof setTimeout> | undefined;
  function showIntegrity() {
    for (const target of ['decker', 'ice'] as const) {
      const meter = panels[target].querySelector('meter')!;
      meter.max = maximum[target];
      meter.value = integrity[target];
      panels[target].querySelector('.ice-integrity-value')!.textContent = `${integrity[target]}/${maximum[target]}`;
    }
  }
  feedback.textContent = '';
  choices.hidden = false;
  finish.textContent = 'Jack out';
  dialog.returnValue = '';
  showIntegrity();

  return new Promise<boolean>((resolve) => {
    dialog.addEventListener('cancel', (event) => event.preventDefault(), { signal });
    dialog.addEventListener('close', () => {
      clearTimeout(disconnectTimer);
      controller.abort();
      resolve(result === 'won');
    }, { once: true, signal });
    choices.addEventListener('click', (event) => {
      const choice = event.target instanceof Element
        ? event.target.closest<HTMLButtonElement>('[data-ice-move]')?.dataset.iceMove
        : undefined;
      const move = icePrograms.find((candidate) => candidate === choice);
      if (result || !move) return;
      const ice = icePrograms[Math.floor(Math.random() * icePrograms.length)];
      const turn = playIceRound(integrity, move, ice);
      integrity = turn.integrity;
      result = turn.result;
      showIntegrity();
      const damage = {
        tie: 'Both sides take 1 integrity damage.',
        win: 'I.C.E. takes 1 integrity damage.',
        loss: 'You take 1 integrity damage.',
      };
      const message = [
        `You ran ${move}. I.C.E. ran ${ice}.`,
        damage[turn.round],
        result === 'won' && 'White I.C.E. defeated.',
        result === 'lost' && 'Connection lost.',
      ].filter(Boolean).join(' ');
      feedback.textContent = message;
      if (result) {
        choices.hidden = true;
        if (result === 'lost') disconnectTimer = setTimeout(() => dialog.close(), 1600);
        finish.textContent = result === 'won' ? 'Continue' : 'Disconnect';
        finish.focus();
      }
    }, { signal });
    dialog.showModal();
    firstMove.focus();
  });
}
