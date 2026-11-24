import { useEffect, useState } from 'react';

/** The value once it has stopped changing for `pause` ms, so typing asks the server only once. */
export function useSettled(value: string, pause: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), pause);
    return () => window.clearTimeout(timer);
  }, [value, pause]);
  return settled;
}
