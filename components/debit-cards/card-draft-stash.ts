let stashed: unknown;

export function stashCardDraft(draft: unknown, onLock: (listener: () => void) => () => void) {
  stashed = draft;
  const stop = onLock(() => {
    clearCardDraft();
    stop();
  });
}

export function peekCardDraft<T>() {
  return stashed as T | undefined;
}

export function clearCardDraft() {
  stashed = undefined;
}
