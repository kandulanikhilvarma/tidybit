const MOVES: Record<string, readonly [number, number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

export interface Controls {
  /** -1 left to 1 right, as seen by the player. */
  right: number;
  /** -1 toward the player to 1 away. */
  forward: number;
  jog: boolean;
  hop: boolean;
}

export interface Keyboard {
  read(): Controls;
  dispose(): void;
}

/** `onPress` fires once per press, not for repeats while a key is held. */
export function createKeyboard(onPress: (code: string) => void): Keyboard {
  const held = new Set<string>();
  const listeners = new AbortController();
  const { signal } = listeners;
  const letGo = () => held.clear();

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // The arrows move a volume slider while it is the one in use.
    if (event.target instanceof HTMLInputElement && event.code.startsWith('Arrow')) return;
    // A button reached with the Tab key is pressed with these.
    if (event.target instanceof HTMLButtonElement && (event.code === 'Enter' || event.code === 'Space')) return;
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
    if (!event.repeat) onPress(event.code);
    held.add(event.code);
  }, { signal });
  window.addEventListener('keyup', (event) => held.delete(event.code), { signal });
  // A button keeps the focus after a mouse click, and Space would press it again instead of making Bit hop.
  window.addEventListener('click', ({ detail }) => {
    const { activeElement } = document;
    if (detail > 0 && activeElement instanceof HTMLButtonElement) activeElement.blur();
  }, { signal });
  // The browser never sends keyup to a tab that lost focus, so Bit would run forever.
  window.addEventListener('blur', letGo, { signal });
  document.addEventListener('visibilitychange', letGo, { signal });

  return {
    read() {
      let right = 0;
      let forward = 0;
      for (const code of held) {
        const move = MOVES[code];
        if (!move) continue;
        right += move[0];
        forward += move[1];
      }
      return {
        right: Math.sign(right),
        forward: Math.sign(forward),
        jog: held.has('ShiftLeft') || held.has('ShiftRight'),
        hop: held.has('Space'),
      };
    },
    dispose: () => listeners.abort(),
  };
}
