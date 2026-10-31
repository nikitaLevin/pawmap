/** Where a signed-in user lands by default. */
export const HOME_PATH = '/home';

/**
 * The `next` page after logging in, only if it stays on this site. A protocol-relative
 * (`//host`) or backslash path would let a crafted login link send the user elsewhere.
 */
export function safeNextPath(value: string | undefined): string {
  if (!value?.startsWith('/')) {
    return HOME_PATH;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return HOME_PATH;
  }
  return decoded.startsWith('//') || decoded.includes('\\') ? HOME_PATH : value;
}
