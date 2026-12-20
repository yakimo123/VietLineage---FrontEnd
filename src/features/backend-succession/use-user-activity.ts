import { useEffect, useState } from 'react';
import { inactivityRepository } from './inactivity-repository';

/** Only trusted, visible user input sends a pulse. Polling, focus and timers never do. */
export function useUserActivity(userId: string) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    let disposed = false;
    let pending = false;
    let lastSent = -Infinity;
    const record = (event: Event) => {
      if (
        !event.isTrusted ||
        document.visibilityState !== 'visible' ||
        pending ||
        Date.now() - lastSent < 30000
      )
        return;
      pending = true;
      void inactivityRepository
        .activity()
        .then(() => {
          if (!disposed) {
            lastSent = Date.now();
            setFailed(false);
          }
        })
        .catch(() => {
          if (!disposed) {
            lastSent = Date.now() - 25000;
            setFailed(true);
          }
        })
        .finally(() => {
          pending = false;
        });
    };
    document.addEventListener('pointerdown', record, { passive: true });
    document.addEventListener('keydown', record);
    return () => {
      disposed = true;
      document.removeEventListener('pointerdown', record);
      document.removeEventListener('keydown', record);
    };
  }, [userId]);
  return failed;
}
