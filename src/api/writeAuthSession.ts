// In-memory write-auth session store (NEVER written to localStorage or sessionStorage).
// Once unlocked via the shared input password, the Bearer token lives strictly in JS memory
// for the active login session and is immediately cleared on logout, manual lock, or reload.

export type WriteAuthModalMode = 'unlock' | 'setup' | 'manage' | 'change';

export interface WriteAuthSnapshot {
  unlocked: boolean;
  configured: boolean;
  needsSetup: boolean;
  envManaged: boolean;
  unlockedAt: number | null;
  expiresAt: number | null;
}

export interface WriteAuthModalRequest {
  open: boolean;
  mode: WriteAuthModalMode;
  reason?: string;
  triggeredByWrite?: boolean;
}

type StateListener = () => void;
type ModalListener = (req: WriteAuthModalRequest) => void;

let activeToken: string | null = null;
let snapshot: WriteAuthSnapshot = {
  unlocked: false,
  configured: false,
  needsSetup: false,
  envManaged: false,
  unlockedAt: null,
  expiresAt: null,
};

let modalState: WriteAuthModalRequest = {
  open: false,
  mode: 'unlock',
};

let pendingUnlockPromise: Promise<string | null> | null = null;
let pendingUnlockResolvers: Array<(token: string | null) => void> = [];

const stateListeners = new Set<StateListener>();
const modalListeners = new Set<ModalListener>();

function emitState() {
  stateListeners.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
}

function emitModal() {
  const copy = { ...modalState };
  modalListeners.forEach((fn) => {
    try {
      fn(copy);
    } catch {}
  });
}

export function getWriteAuthToken(): string | null {
  if (!activeToken) return null;
  if (snapshot.expiresAt && Date.now() >= snapshot.expiresAt) {
    clearWriteAuthSession();
    return null;
  }
  return activeToken;
}

export function getWriteAuthSnapshot(): WriteAuthSnapshot {
  if (activeToken && snapshot.expiresAt && Date.now() >= snapshot.expiresAt) {
    clearWriteAuthSession();
  }
  return snapshot;
}

export function subscribeWriteAuthState(listener: StateListener): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function subscribeWriteAuthModal(listener: ModalListener): () => void {
  modalListeners.add(listener);
  listener({ ...modalState });
  return () => {
    modalListeners.delete(listener);
  };
}

export function syncWriteAuthStatusFromServer(status: {
  configured?: boolean;
  needsSetup?: boolean;
  envManaged?: boolean;
  unlocked?: boolean;
  unlockedAt?: number | null;
  expiresAt?: number | null;
}) {
  const isUnlocked = Boolean(status.unlocked && activeToken);
  if (!isUnlocked && activeToken) {
    activeToken = null;
  }
  snapshot = {
    unlocked: isUnlocked,
    configured: Boolean(status.configured),
    needsSetup: Boolean(status.needsSetup),
    envManaged: Boolean(status.envManaged),
    unlockedAt: isUnlocked ? (status.unlockedAt ?? snapshot.unlockedAt) : null,
    expiresAt: isUnlocked ? (status.expiresAt ?? snapshot.expiresAt) : null,
  };
  emitState();
}

export function setWriteAuthSession(params: {
  token: string;
  unlockedAt?: number;
  expiresAt?: number;
  configured?: boolean;
  envManaged?: boolean;
}) {
  activeToken = params.token;
  snapshot = {
    unlocked: true,
    configured: params.configured ?? true,
    needsSetup: false,
    envManaged: Boolean(params.envManaged),
    unlockedAt: params.unlockedAt ?? Date.now(),
    expiresAt: params.expiresAt ?? null,
  };
  emitState();
  resolvePendingUnlock(activeToken);
}

export function clearWriteAuthSession() {
  activeToken = null;
  snapshot = {
    ...snapshot,
    unlocked: false,
    unlockedAt: null,
    expiresAt: null,
  };
  emitState();
}

export function openWriteAuthModal(
  mode?: WriteAuthModalMode,
  options?: { reason?: string; triggeredByWrite?: boolean }
) {
  const resolvedMode: WriteAuthModalMode =
    mode ||
    (snapshot.unlocked ? 'manage' : snapshot.needsSetup ? 'setup' : 'unlock');

  modalState = {
    open: true,
    mode: resolvedMode,
    reason: options?.reason,
    triggeredByWrite: Boolean(options?.triggeredByWrite),
  };
  emitModal();
}

export function closeWriteAuthModal() {
  modalState = {
    open: false,
    mode: modalState.mode,
    reason: undefined,
    triggeredByWrite: false,
  };
  emitModal();
  resolvePendingUnlock(null);
}

function resolvePendingUnlock(token: string | null) {
  if (pendingUnlockResolvers.length > 0) {
    const resolvers = [...pendingUnlockResolvers];
    pendingUnlockResolvers = [];
    pendingUnlockPromise = null;
    resolvers.forEach((resolve) => {
      try {
        resolve(token);
      } catch {}
    });
  }
}

/**
 * Called automatically by requestJson when a mutation returns HTTP 423 WRITE_AUTH_REQUIRED.
 * Opens the modal once, coalesces concurrent requests, and resolves with the unlocked token
 * (so the original mutation retries seamlessly) or null if cancelled.
 */
export function requestWriteUnlock(options?: {
  needsSetup?: boolean;
  envManaged?: boolean;
  reason?: string;
}): Promise<string | null> {
  if (options) {
    snapshot = {
      ...snapshot,
      needsSetup: options.needsSetup ?? snapshot.needsSetup,
      configured: options.needsSetup !== undefined ? !options.needsSetup : snapshot.configured,
      envManaged: options.envManaged ?? snapshot.envManaged,
      unlocked: false,
      unlockedAt: null,
      expiresAt: null,
    };
    activeToken = null;
    emitState();
  }

  if (pendingUnlockPromise) {
    return pendingUnlockPromise;
  }

  pendingUnlockPromise = new Promise<string | null>((resolve) => {
    pendingUnlockResolvers.push(resolve);
  });

  const targetMode: WriteAuthModalMode = options?.needsSetup ? 'setup' : 'unlock';
  openWriteAuthModal(targetMode, {
    reason: options?.reason,
    triggeredByWrite: true,
  });

  return pendingUnlockPromise;
}
