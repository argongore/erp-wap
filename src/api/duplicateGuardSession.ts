import type { DuplicateTransactionMatch } from '../server/types.ts';

export interface DuplicateConfirmPromptState {
  open: boolean;
  message: string;
  match: DuplicateTransactionMatch | null;
}

type PromptListener = (state: DuplicateConfirmPromptState) => void;

let currentState: DuplicateConfirmPromptState = {
  open: false,
  message: '',
  match: null,
};

let activeResolver: ((confirmed: boolean) => void) | null = null;
const listeners = new Set<PromptListener>();

function emit() {
  const copy = { ...currentState };
  listeners.forEach((fn) => {
    try {
      fn(copy);
    } catch {}
  });
}

export function subscribeDuplicateConfirm(listener: PromptListener): () => void {
  listeners.add(listener);
  listener({ ...currentState });
  return () => {
    listeners.delete(listener);
  };
}

export function requestDuplicateConfirmation(
  match: DuplicateTransactionMatch,
  message?: string
): Promise<boolean> {
  if (activeResolver) {
    activeResolver(false);
    activeResolver = null;
  }

  return new Promise<boolean>((resolve) => {
    activeResolver = resolve;
    currentState = {
      open: true,
      message:
        message ||
        'Sistem mendeteksi transaksi dengan nominal dan pihak yang sama sudah tercatat sebelumnya.',
      match,
    };
    emit();
  });
}

export function resolveDuplicateConfirmation(confirmed: boolean) {
  currentState = {
    open: false,
    message: '',
    match: null,
  };
  emit();
  if (activeResolver) {
    const fn = activeResolver;
    activeResolver = null;
    fn(confirmed);
  }
}
