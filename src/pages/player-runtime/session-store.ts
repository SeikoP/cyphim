import { useSyncExternalStore } from "react";

export interface SessionStore<T> {
  getState: () => T;
  setState: (patch: Partial<T> | ((current: T) => Partial<T>)) => void;
  replaceState: (nextState: T) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createSessionStore<T>(initialState: T): SessionStore<T> {
  let state = initialState;
  const listeners = new Set<() => void>();

  const emit = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  return {
    getState: () => state,
    setState: (patch) => {
      const nextPatch = typeof patch === "function" ? patch(state) : patch;
      state = { ...state, ...nextPatch };
      emit();
    },
    replaceState: (nextState) => {
      state = nextState;
      emit();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function useSessionStoreValue<T>(store: SessionStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
