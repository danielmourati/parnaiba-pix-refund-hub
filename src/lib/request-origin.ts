/** Exact public origin of the owner's self-hosted copy; override after a domain change. */
export const SELF_HOSTED_ORIGIN = "http://2.25.246.246";

/** Marker the server puts in the 403 body so the staff screen can name the cause. */
export const ORIGIN_BLOCKED_MARKER = "ORIGEM_BLOQUEADA";

/** Configured origins: one or more, separated by commas; spaces and a trailing slash are tolerated. */
function configuredOrigins(publicOrigin: string): string[] {
  const out: string[] = [];
  for (const raw of publicOrigin.split(",")) {
    const value = raw.trim().replace(/\/+$/, "");
    if (value === "") continue;
    try {
      const url = new URL(value);
      if (url.origin === value && ["http:", "https:"].includes(url.protocol)) out.push(url.origin);
    } catch {
      // ignore a malformed entry; the others still apply
    }
  }
  return out;
}

export function isTrustedRequestOrigin(origin: string, requestUrl: string, publicOrigin: string): boolean {
  try {
    const incoming = new URL(origin);
    // Origin headers must be an origin, not credentials, a path or a look-alike prefix.
    if (incoming.origin !== origin || !["http:", "https:"].includes(incoming.protocol)) return false;
    if (origin === new URL(requestUrl).origin) return true;
    return configuredOrigins(publicOrigin).includes(origin);
  } catch {
    return false;
  }
}
