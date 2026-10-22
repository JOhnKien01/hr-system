// utils/logger.js
//
// Lightweight client-side diagnostic logger for the HRMS frontend.
//
//   * Levels: DEBUG / INFO / WARN / ERROR. Defaults to INFO; override with
//     VITE_LOG_LEVEL (e.g. set to DEBUG for verbose output).
//   * Generates request ids that are sent to the backend as the X-Request-Id
//     header, so a single user action can be traced frontend → API → DB by
//     matching on the same id.
//   * Emits JSON-ish styled lines to the browser console, coloured by level.

const LEVELS = { DEBUG: 10, INFO: 20, WARN: 30, ERROR: 40 };

const DEFAULT_LEVEL = "INFO";
const LEVEL_NAME = String(import.meta.env?.VITE_LOG_LEVEL || DEFAULT_LEVEL).toUpperCase();
const THRESHOLD = LEVELS[LEVEL_NAME] ?? LEVELS.INFO;

let sequence = 0;

// New correlation id for a single frontend → backend request.
export function nextRequestId() {
  sequence += 1;
  return `fe-${Date.now().toString(36)}-${sequence}`;
}

// Keys that are never written to the console.
const REDACT_PATTERN = /pass(word|wd)?|token|authorization|auth|secret|api[-_ ]?key|bearer/i;

function redact(value, depth = 0) {
  if (value === null || value === undefined || depth > 5) return value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  const out = {};
  for (const key of Object.keys(value)) {
    out[key] = REDACT_PATTERN.test(key) ? "[REDACTED]" : redact(value[key], depth + 1);
  }
  return out;
}

function emit(level, module, message, context) {
  if (LEVELS[level] < THRESHOLD) return;
  const ts = new Date().toISOString();
  const contextPortion =
    context === undefined || context === null ? "" : ` ${JSON.stringify(redact(context))}`;
  const line = `%c[${ts}] [${level}] [${module}] ${message}${contextPortion}`;
  const styles = {
    DEBUG: "color:#8b5cf6",
    INFO: "color:#0ea5e9",
    WARN: "color:#f59e0b;font-weight:600",
    ERROR: "color:#ef4444;font-weight:700",
  }[level];
  if (level === "ERROR") console.error(line, styles);
  else if (level === "WARN") console.warn(line, styles);
  else console.log(line, styles);
}

// Factory: returns a logger bound to a module name.
export function createLogger(module) {
  return {
    debug: (message, context) => emit("DEBUG", module, message, context),
    info: (message, context) => emit("INFO", module, message, context),
    warn: (message, context) => emit("WARN", module, message, context),
    error: (message, context) => emit("ERROR", module, message, context),
  };
}

// Convenience for the API layer: performs a fetch with an X-Request-Id header
// and logs the request lifecycle (start / status+duration / error).
// Behavioral contract is identical to a plain fetch — the same Response (or the
// caller's own thrown error) is returned. The request body is never logged.
//
// The session cookie IS the login state, so every call carries credentials.
// The app is normally same-origin (the Vite proxy serves /api), where cookies
// ride along anyway; "include" is what keeps that true when the API is
// reached from another origin on the LAN.
export async function apiFetch(input, options = {}) {
  const requestId = nextRequestId();
  const method = (options.method || "GET").toUpperCase();
  const url = typeof input === "string" ? input : input.url;

  const log = createLogger("api");
  log.debug("request_start", { id: requestId, method, url });

  const headers = new Headers(options.headers || {});
  headers.set("X-Request-Id", requestId);

  // Attach the logged-in identity (X-Actor) on writes so the backend audit
  // trail can attribute each change to a user. No-op when not signed in.
  if (method !== "GET" && !headers.has("X-Actor")) {
    try {
      const actor = localStorage.getItem("hris_actor_email");
      if (actor) headers.set("X-Actor", actor);
    } catch {
      /* storage unavailable — request proceeds without the header */
    }
  }

  const startedAt = performance.now();
  try {
    const response = await fetch(input, {
      ...options,
      credentials: options.credentials ?? "include",
      headers,
    });
    const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;
    if (!response.ok) {
      log.warn("request_rejected", { id: requestId, method, url, status: response.status, durationMs });
    } else {
      log.debug("request_end", { id: requestId, method, url, status: response.status, durationMs });
    }
    return response;
  } catch (err) {
    const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;
    log.error("request_failed", {
      id: requestId,
      method,
      url,
      durationMs,
      error: err instanceof Error ? { name: err.name, message: err.message } : String(err),
    });
    throw err;
  }
}