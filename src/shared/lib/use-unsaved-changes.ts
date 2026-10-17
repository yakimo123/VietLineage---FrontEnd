import { createContext, useContext, useId, useLayoutEffect } from 'react';

export type UnsavedChangesOptions = {
  dirty: boolean;
  pending?: boolean;
  description?: string;
};

export type NavigationGuardController = {
  register: (id: string, options: UnsavedChangesOptions) => void;
  unregister: (id: string) => void;
  markClean: (id: string) => void;
  confirm: (action: () => void, id?: string) => void;
};

export const NavigationGuardContext = createContext<NavigationGuardController | null>(null);

function useController() {
  const controller = useContext(NavigationGuardContext);
  if (!controller) throw new Error('UnsavedChangesProvider is required');
  return controller;
}

/** A single application blocker protects all registered forms, including browser Back. */
export function useUnsavedChanges({ dirty, pending = false, description }: UnsavedChangesOptions) {
  const controller = useController();
  const id = useId();
  useLayoutEffect(() => {
    controller.register(id, { dirty, pending, description });
  }, [controller, id, dirty, pending, description]);
  useLayoutEffect(() => () => controller.unregister(id), [controller, id]);
  return {
    // Release synchronously: setting form state and then navigating happens in the same tick.
    markClean: () => controller.markClean(id),
    confirmDiscard: (action: () => void) => controller.confirm(action, id),
  };
}

/** Confirm before an action with side effects (e.g. logout), not after deleting the session. */
export function useConfirmNavigation() {
  return useController().confirm;
}
