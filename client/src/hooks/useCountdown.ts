import { useEffect, useState } from 'react';

export function useCountdown(deadline: number | null | undefined): number | null {
  const [left, setLeft] = useState<number | null>(() => (deadline ? Math.max(0, deadline - Date.now()) : null));

  useEffect(() => {
    if (!deadline) {
      setLeft(null);
      return;
    }
    const tick = () => setLeft(Math.max(0, deadline - Date.now()));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [deadline]);

  return left;
}
