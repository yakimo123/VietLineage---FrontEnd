import { useEffect, useState } from 'react';

const maximumTimeout = 2_147_483_647;

/** Observe the deadline independently of query snapshots or structural sharing. */
export function startSubscriptionExpiryClock(
  expiresAt: string | null | undefined,
  onTick: (timestamp: number) => void,
) {
  const deadline = expiresAt ? new Date(expiresAt).getTime() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  function refresh() {
    if (disposed) return;
    if (timer !== undefined) clearTimeout(timer);
    const timestamp = Date.now();
    onTick(timestamp);
    if (deadline !== null && Number.isFinite(deadline) && deadline > timestamp)
      timer = setTimeout(refresh, Math.min(deadline - timestamp, maximumTimeout));
  }
  refresh();
  return {
    refresh,
    dispose() {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}

export function useSubscriptionNow(expiresAt: string | null | undefined) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const clock = startSubscriptionExpiryClock(expiresAt, (timestamp) =>
      setNow(new Date(timestamp)),
    );
    const onVisible = () => {
      if (document.visibilityState === 'visible') clock.refresh();
    };
    window.addEventListener('focus', clock.refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clock.dispose();
      window.removeEventListener('focus', clock.refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [expiresAt]);
  return now;
}
