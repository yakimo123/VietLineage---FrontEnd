import { ViewTransition, useState, type ReactNode } from 'react';
import { motionAllowed } from './motion';

/**
 * Names that tie one thing — a person's portrait and name, an event, a post title — to its place
 * on the next screen. During a route change (a React transition) React hands them to the
 * browser's view transitions, which carry the element from where it was to where it lands. A
 * name must be unique on a screen; a browser without view transitions simply changes screens.
 */
export const sharedName = {
  portrait: (memberId: number) => `vl-portrait-${memberId}`,
  person: (memberId: number) => `vl-person-${memberId}`,
  event: (eventId: number) => `vl-event-${eventId}`,
  post: (slug: string) => `vl-post-${slug}`,
};

/**
 * Whether this part of the screen takes part in view transitions, decided once when it appears:
 * never with reduced motion (the screen then simply changes, and no transition is started at
 * all). Deciding once keeps the tree stable if the preference changes while a screen is open.
 */
function useTransitions() {
  const [allowed] = useState(motionAllowed);
  return allowed;
}

/**
 * Carries its single child to the element of the same name on the next screen (`.vt-morph`).
 * Appearing, disappearing or changing on its own does not animate it.
 */
export function Shared({ name, children }: { name: string | null; children: ReactNode }) {
  const allowed = useTransitions();
  if (!name || !allowed) return children;
  return (
    <ViewTransition name={name} share="vt-morph" default="none">
      {children}
    </ViewTransition>
  );
}

/**
 * One screen of the app frame. Key it by the screen's identity: when the route changes (a React
 * transition) the screen being left fades out where it was (`.vt-page-out`) while the next one
 * makes its usual entrance (`.vt-page-in`); shared portraits and titles travel between them.
 */
export function ScreenTransition({ children }: { children: ReactNode }) {
  const allowed = useTransitions();
  if (!allowed) return children;
  return (
    <ViewTransition enter="vt-page-in" exit="vt-page-out" default="none">
      {children}
    </ViewTransition>
  );
}
