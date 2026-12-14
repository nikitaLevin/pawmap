/**
 * Characters that free text from users must not contain:
 * - C0 and C1 control characters: NUL is refused by Postgres `text` (a 500 instead of a 400),
 *   and the rest (escape sequences, bell) have no business in a profile;
 * - bidirectional overrides and isolates (U+202A–U+202E, U+2066–U+2069), which make a name
 *   read differently from what it is ("Alex‮gnp.exe").
 * Tab and line breaks are allowed only in multi-line text.
 */
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const SINGLE_LINE_FORBIDDEN = /[\u0000-\u001F\u007F-\u009F‪-‮⁦-⁩]/u;
// eslint-disable-next-line no-control-regex -- as above, minus tab, line feed and carriage return
const MULTI_LINE_FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩]/u;

export const FORBIDDEN_CHARACTERS_MESSAGE = 'Contains characters that are not allowed';

export function isSingleLineText(text: string): boolean {
  return !SINGLE_LINE_FORBIDDEN.test(text);
}

export function isMultiLineText(text: string): boolean {
  return !MULTI_LINE_FORBIDDEN.test(text);
}
