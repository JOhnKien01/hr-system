import { useEffect, useState } from "react";

export const CONFIRM_COUNTDOWN_MS = 2000;

export default function useConfirmCountdown(open) {
  const [ready, setReady] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    setReady(false);
  }

  useEffect(() => {
    if (!open) return undefined;

    const timer = setTimeout(() => setReady(true), CONFIRM_COUNTDOWN_MS);
    return () => clearTimeout(timer);
  }, [open]);

  return ready;
}
