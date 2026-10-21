import { apiFetch } from "./logger.js";

// A request that never answers would leave the UI stuck in its loading state
// forever. Every auth call gets a deadline; on expiry the caller gets a
// normal Error it can show and recover from.
//
//   fetchWithTimeout(url, options)                 -> uses the app's apiFetch
//   fetchWithTimeout(url, options, myFetcher)      -> for tests
//
// The fetcher is an OPTIONAL last argument on purpose: the fetcher is always
// the app's own apiFetch, so there is nothing for a call site to get wrong.

export const REQUEST_TIMEOUT_MS = 20000;

export async function fetchWithTimeout(url, options = {}, fetcher = apiFetch, timeoutMs = REQUEST_TIMEOUT_MS) {
  // A wrong call site used to surface as the cryptic "fetcher is not a
  // function" - say what is actually wrong instead.
  if (typeof fetcher !== "function") {
    throw new Error(
      "fetchWithTimeout: the fetcher must be a function (the app's apiFetch)."
    );
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetcher(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err && err.name === "AbortError") {
      const timeout = new Error(
        "The server took too long to respond. Please check your connection and try again."
      );
      timeout.code = "TIMEOUT";
      throw timeout;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
