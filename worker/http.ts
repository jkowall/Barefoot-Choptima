/** Response, cookie, and request-origin helpers for the API. */

/** Headers on every API response. `public/_headers` covers static assets only, not Worker responses. */
const API_HEADERS: Readonly<Record<string, string>> = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
};

export function json(body: unknown, status = 200, extraHeaders: HeadersInit = {}): Response {
  const headers = new Headers(API_HEADERS);
  headers.set("content-type", "application/json; charset=utf-8");
  for (const [name, value] of new Headers(extraHeaders)) headers.append(name, value);
  return new Response(JSON.stringify(body), { status, headers });
}

export function error(status: number, code: string, extraHeaders: HeadersInit = {}): Response {
  return json({ error: code }, status, extraHeaders);
}

/** A 303 redirect back into the app, carrying any cookies to set or clear. */
export function redirect(location: string, cookies: readonly string[] = []): Response {
  const headers = new Headers(API_HEADERS);
  headers.set("location", location);
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (header === null) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

export interface CookieOptions {
  readonly maxAgeSeconds: number;
  readonly sameSite: "Lax" | "None";
}

/**
 * A `__Host-` cookie: Secure, HttpOnly, Path=/, and no Domain, so it cannot be set or read by a
 * sibling subdomain.
 */
export function hostCookie(name: string, value: string, options: CookieOptions): string {
  return `${name}=${value}; Max-Age=${options.maxAgeSeconds}; Path=/; Secure; HttpOnly; SameSite=${options.sameSite}`;
}

export function clearCookie(name: string, sameSite: CookieOptions["sameSite"]): string {
  return hostCookie(name, "", { maxAgeSeconds: 0, sameSite });
}

/**
 * Cross-site request forgery guard for cookie-authenticated writes: the browser's Origin header must
 * be the app's own origin. SameSite=Lax on the session cookie is the first line; this is the second.
 */
export function isSameOrigin(request: Request, appOrigin: string): boolean {
  return request.headers.get("origin") === appOrigin;
}

/** Reads a JSON body of at most `maxBytes`; null when it is missing, too large, or not JSON. */
export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return null;
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
