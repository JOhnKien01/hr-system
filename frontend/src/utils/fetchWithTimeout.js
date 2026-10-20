// A request that never answers would leave the UI stuck in its loading state
// forever. Every auth call gets a deadline; on expiry the caller gets a
// normal Error it can show and recover from.
//
// The fetcher is injected so this stays testable without a browser.

export const REQUEST_TIMEOUT_MS = 20000;

export async function fetchWithTimeout(fetcher, url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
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
