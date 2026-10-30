import { useEffect, useState } from "react";

import { philippineToday } from "../utils/contractExpiration";

// The current date in Asia/Manila as "YYYY-MM-DD", kept current while the page
// stays open: the expiration badges roll over at Philippine midnight (and as
// soon as the tab is focused again) without re-fetching anything — the date is
// the only input that changes, and the saved end dates are already loaded.

const RECHECK_MS = 60 * 1000;

export default function usePhilippineToday() {
  const [today, setToday] = useState(philippineToday);

  useEffect(() => {
    const sync = () => setToday(philippineToday());

    const timer = setInterval(sync, RECHECK_MS);

    // A tab that was asleep can miss the midnight tick; catching up on focus
    // and on returning to the tab keeps the badge honest without polling the
    // server.
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return today;
}
