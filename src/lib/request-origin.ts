/** Exact public origin of the owner's self-hosted copy; override after a domain change. */
export const SELF_HOSTED_ORIGIN = "http://2.25.246.246";

export function isTrustedRequestOrigin(origin: string, requestUrl: string, publicOrigin: string): boolean {
  try {
    const incoming = new URL(origin);
    // Origin headers must be an origin, not credentials, a path or a look-alike prefix.
    if (incoming.origin !== origin || !["http:", "https:"].includes(incoming.protocol)) return false;
    if (origin === new URL(requestUrl).origin) return true;
    const configured = new URL(publicOrigin);
    return configured.origin === publicOrigin && origin === configured.origin;
  } catch {
    return false;
  }
}