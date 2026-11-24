import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

function leaveBrowserFullScreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}

/**
 * The clan page with a switch to see it alone on the whole screen, as a visitor sees a website
 * (Duy, 24/11): the page covers the window over the app frame, and the browser is asked for its
 * own full screen too; where the browser refuses, the page still covers the window. The switch,
 * Esc or the browser's own exit all leave. Reading a post keeps it; leaving the clan page ends it.
 * `screen` names what is shown (the page or one post): a new one starts at its top.
 */
export function SiteStage({ screen, children }: { screen: string; children: ReactNode }) {
  const [full, setFull] = useState(false);
  const wanted = useRef(false);
  const stage = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    stage.current?.scrollTo({ top: 0 });
  }, [screen]);

  useEffect(() => {
    if (!full) return;
    const leave = () => {
      wanted.current = false;
      setFull(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) leave();
    };
    const onBrowserExit = () => {
      if (!document.fullscreenElement) leave();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onBrowserExit);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onBrowserExit);
      wanted.current = false;
      leaveBrowserFullScreen();
    };
  }, [full]);

  function enter() {
    wanted.current = true;
    setFull(true);
    if (!document.fullscreenEnabled || document.fullscreenElement) return;
    document.documentElement.requestFullscreen().then(
      // Left again before the browser answered: give its full screen back at once.
      () => {
        if (!wanted.current) leaveBrowserFullScreen();
      },
      // Refused (or not allowed here): the page still covers the window.
      () => undefined,
    );
  }

  function leave() {
    wanted.current = false;
    setFull(false);
  }

  return (
    <div ref={stage} className={full ? 'api-site-stage is-full' : 'api-site-stage'}>
      <div className="api-site-stage-bar">
        {full && <p>Đang xem toàn màn hình. Nhấn Esc để thoát.</p>}
        <button type="button" className="button button-secondary" onClick={full ? leave : enter}>
          {full ? (
            <Minimize2 size={16} aria-hidden="true" />
          ) : (
            <Maximize2 size={16} aria-hidden="true" />
          )}
          {full ? 'Thoát toàn màn hình' : 'Xem toàn màn hình'}
        </button>
      </div>
      {children}
    </div>
  );
}
