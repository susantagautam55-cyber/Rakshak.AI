const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_COOKIE_HEADER_LENGTH = 8192;
const SESSION_COOKIE_NAME = "__Host-rakshak_session";
const CSRF_COOKIE_NAME = "__Host-rakshak_csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function readHeader(request, name) {
  const headers = request?.headers;
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) return null;
  const matches = Object.entries(headers).filter(([key]) => key.toLowerCase() === name);
  if (matches.length > 1) throw new Error("INVALID_REQUEST_HEADER");
  if (matches.length === 0) return null;
  const value = matches[0][1];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("INVALID_REQUEST_HEADER");
  }
  return value;
}

function validToken(value) {
  if (typeof value !== "string" || !TOKEN_PATTERN.test(value)) return false;
  const bytes = Buffer.from(value, "base64url");
  return bytes.length === 32 && bytes.toString("base64url") === value;
}

function cookieExpiry(session, now) {
  const expiresAt = Date.parse(session?.expiresAt);
  if (!Number.isFinite(expiresAt)) throw new Error("INVALID_SESSION_EXPIRY");
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error("INVALID_COOKIE_TIME");
  }
  const maxAge = Math.floor((expiresAt - now.getTime()) / 1000);
  if (maxAge < 1) throw new Error("SESSION_EXPIRED");
  return {
    expires: new Date(expiresAt).toUTCString(),
    maxAge
  };
}

function normalizeOrigin(value, allowLocalHttp) {
  if (typeof value !== "string" || value.length === 0 || value !== value.trim() || value === "null") {
    throw new Error("INVALID_ALLOWED_ORIGIN");
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("INVALID_ALLOWED_ORIGIN");
  }

  if (parsed.username || parsed.password || parsed.pathname !== "/" ||
      parsed.search || parsed.hash || parsed.origin !== value) {
    throw new Error("INVALID_ALLOWED_ORIGIN");
  }

  if (parsed.protocol !== "https:") {
    if (!(allowLocalHttp && parsed.protocol === "http:" && LOCAL_HOSTS.has(parsed.hostname))) {
      throw new Error("INVALID_ALLOWED_ORIGIN");
    }
  }

  return parsed.origin;
}

export function parseSessionCookie(request) {
  const header = readHeader(request, "cookie");
  if (header === null) return null;
  if (header.length > MAX_COOKIE_HEADER_LENGTH) throw new Error("INVALID_SESSION_COOKIE");

  let token = null;
  for (const part of header.split(";")) {
    const pair = part.trim();
    if (!pair) continue;

    const separator = pair.indexOf("=");
    const name = separator === -1 ? pair : pair.slice(0, separator);
    if (name !== SESSION_COOKIE_NAME) continue;

    if (token !== null || separator === -1) {
      throw new Error("INVALID_SESSION_COOKIE");
    }
    const value = pair.slice(separator + 1);
    if (!validToken(value)) throw new Error("INVALID_SESSION_COOKIE");
    token = value;
  }

  return token;
}

export function createSessionCookie(session, { now = new Date() } = {}) {
  if (!validToken(session?.token)) throw new Error("INVALID_SESSION_TOKEN");
  const expiry = cookieExpiry(session, now);
  return SESSION_COOKIE_NAME + "=" + session.token +
    "; Path=/; Secure; HttpOnly; SameSite=Lax" +
    "; Expires=" + expiry.expires +
    "; Max-Age=" + expiry.maxAge;
}

export function clearSessionCookie() {
  return SESSION_COOKIE_NAME +
    "=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT";
}

export function createCsrfCookie(session, { now = new Date() } = {}) {
  if (!validToken(session?.csrfToken)) throw new Error("INVALID_CSRF_TOKEN");
  const expiry = cookieExpiry(session, now);
  return CSRF_COOKIE_NAME + "=" + session.csrfToken +
    "; Path=/; Secure; SameSite=Lax" +
    "; Expires=" + expiry.expires +
    "; Max-Age=" + expiry.maxAge;
}

export function clearCsrfCookie() {
  return CSRF_COOKIE_NAME +
    "=; Path=/; Secure; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT";
}

export function createCookieSessionVerifier({ sessionStore }) {
  if (!sessionStore || typeof sessionStore.resolve !== "function") {
    throw new Error("SESSION_STORE_REQUIRED");
  }

  return async function verifySession(request) {
    const token = parseSessionCookie(request);
    if (!token) return null;
    return sessionStore.resolve(token);
  };
}

export function createBrowserRequestGuard({
  allowedOrigins,
  sessionStore,
  allowLocalHttp = false
}) {
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length === 0) {
    throw new Error("ALLOWED_ORIGINS_REQUIRED");
  }
  if (!sessionStore || typeof sessionStore.verifyCsrf !== "function") {
    throw new Error("SESSION_STORE_REQUIRED");
  }
  if (typeof allowLocalHttp !== "boolean") throw new Error("INVALID_LOCAL_ORIGIN_POLICY");

  const origins = new Set(allowedOrigins.map(origin => normalizeOrigin(origin, allowLocalHttp)));
  if (origins.size !== allowedOrigins.length) throw new Error("DUPLICATE_ALLOWED_ORIGIN");

  return Object.freeze({
    async authorize(request, session) {
      const method = typeof request?.method === "string" ? request.method.toUpperCase() : "";
      if (!method) throw new Error("INVALID_REQUEST_METHOD");
      if (SAFE_METHODS.has(method)) return true;

      const originHeader = readHeader(request, "origin");
      if (originHeader === null) throw new Error("REQUEST_ORIGIN_NOT_ALLOWED");

      let origin;
      try {
        origin = normalizeOrigin(originHeader, allowLocalHttp);
      } catch {
        throw new Error("REQUEST_ORIGIN_NOT_ALLOWED");
      }
      if (!origins.has(origin)) throw new Error("REQUEST_ORIGIN_NOT_ALLOWED");

      if (!session || typeof session.sessionId !== "string") {
        throw new Error("AUTHENTICATION_REQUIRED");
      }
      const csrfToken = readHeader(request, "x-csrf-token");
      if (csrfToken === null || !await sessionStore.verifyCsrf(session.sessionId, csrfToken)) {
        throw new Error("CSRF_VALIDATION_FAILED");
      }
      return true;
    }
  });
}
