/** Web pages that read an emailed token (apps/web, step 9 PR B). */
export type EmailLinkPath = '/verify-email' | '/reset-password';

/**
 * A link to the web app built from configuration only (`WEB_ORIGIN`), never from the request,
 * so a forged `Host` header cannot point a reset link at another site. The token travels in the
 * fragment, which browsers send to no server: it stays out of access logs and `Referer`.
 */
export function emailLink(webOrigin: string, path: EmailLinkPath, token: string): string {
  const url = new URL(path, new URL(webOrigin).origin);
  url.hash = `token=${token}`;
  return url.toString();
}
