import { useEffect, useState } from 'react';
import { formatClock, formatUtcOffset } from '../lib/format';

export interface ClockValue {
  local: string;
  utc: string;
  offset: string;
}

export function useClock(): ClockValue {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return {
    local: formatClock(now),
    utc: formatClock(now, true),
    offset: formatUtcOffset(now),
  };
}
