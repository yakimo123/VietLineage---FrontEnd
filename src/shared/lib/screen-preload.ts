import { matchPath } from 'react-router-dom';

type Loadable = { load: () => Promise<unknown> };
let screens: { pattern: string; load: () => Promise<unknown> }[] = [];

/** The app's screens by route pattern, in route order (static paths before parameters). */
export function registerScreens(list: ReadonlyArray<readonly [string, Loadable]>) {
  screens = list.map(([pattern, screen]) => ({ pattern, load: screen.load }));
}

/**
 * Fetch the code of the screen a link leads to while the pointer rests on it (or focus reaches
 * it), so following the link never waits for code and the change of screen can be animated.
 */
export function preloadScreen(to: string) {
  const path = to.split(/[?#]/, 1)[0] ?? '';
  const screen = screens.find((item) => matchPath({ path: item.pattern, end: true }, path));
  void screen?.load().catch(() => undefined);
}
