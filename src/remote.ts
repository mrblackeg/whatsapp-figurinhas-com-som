/**
 * Remote access for the two local pages. By default they listen on 127.0.0.1 and only this machine reaches them.
 * With PAGE_HOST=0.0.0.0 plus BOT_API_TOKEN they can sit behind a proxy (the Vercel app): every API route then
 * requires `Authorization: Bearer <BOT_API_TOKEN>`.
 */

/** Address the pages listen on. 127.0.0.1 keeps them private. */
export const bindHost = (): string => process.env.PAGE_HOST?.trim() || '127.0.0.1';

/** Shared secret a remote client (the Vercel proxy) sends. Empty = local-only mode, no token needed. */
export const apiToken = (): string => process.env.BOT_API_TOKEN?.trim() || '';

/**
 * Remote mode: the pages are bound to a public interface AND a token exists. Only then is the token required,
 * so a local install (127.0.0.1) keeps working without a password.
 */
export const remoteMode = (): boolean => {
  const host = bindHost();
  return host !== '127.0.0.1' && host !== 'localhost' && !!apiToken();
};

/** True when the request carries the exact bearer token. False when no token is configured. */
export function authorized(headers: Record<string, string | string[] | undefined>): boolean {
  const token = apiToken();
  if (!token) return false;
  const raw = headers.authorization;
  const given = Array.isArray(raw) ? raw[0] ?? '' : raw ?? '';
  const expected = `Bearer ${token}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && a.equals(b);
}
