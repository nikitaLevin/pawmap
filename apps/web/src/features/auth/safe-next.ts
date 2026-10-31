/** Where a signed-in user lands by default. */
export const HOME_PATH = '/home';

/** Whitespace, control and line-separator characters, which URL parsers strip or reinterpret. */
function isUnsafeCharacter(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  const isControl = code <= 0x20 || (code >= 0x7f && code <= 0x9f);
  const isLineSeparator = code === 0x2028 || code === 0x2029;
  return isControl || isLineSeparator || character === '\\';
}
function hasUnsafeCharacter(value: string): boolean {
  for (const character of value) {
    if (isUnsafeCharacter(character)) {
      return true;
    }
  }
  return false;
}

const RESOLVE_BASE = 'http://pawmap.invalid';

/**
 * The `next` page after logging in, only if it resolves to this site. `/\t/host` and `//host`
 * look like paths, but a URL parser strips the tab or reads the double slash and navigates to
 * another site right after the user entered their password, so the value is resolved and its
 * origin compared rather than pattern-matched alone.
 */
export function safeNextPath(value: string | undefined): string {
  if (!value?.startsWith('/') || hasUnsafeCharacter(value)) {
    return HOME_PATH;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return HOME_PATH;
  }
  if (decoded.startsWith('//') || decoded.includes('\\')) {
    return HOME_PATH;
  }
  const resolved = URL.parse(value, RESOLVE_BASE);
  if (resolved?.origin !== RESOLVE_BASE) {
    return HOME_PATH;
  }
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}
