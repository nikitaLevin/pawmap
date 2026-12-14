// Fails CI when an accepted audit advisory is past its expiry date, or when the advisories pnpm
// ignores (pnpm-workspace.yaml, auditConfig.ignoreGhsas) and the dated list in
// .github/audit-exceptions.json disagree. No dependencies, so it runs without an install.
//
//   node scripts/check-audit-exceptions.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EXCEPTIONS_FILE = '.github/audit-exceptions.json';
const WORKSPACE_FILE = 'pnpm-workspace.yaml';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A list item that is a GHSA id, optionally quoted: `- GHSA-xxxx-xxxx-xxxx`. */
const GHSA_ITEM = /^\s*-\s*['"]?(GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4})['"]?\s*$/;

/**
 * The GHSA ids under `auditConfig.ignoreGhsas`. A small line reader instead of a YAML parser,
 * so the check needs no dependencies: it reads the block's list items and stops at the next
 * top-level key.
 */
export function ignoredGhsasFromWorkspace(text) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === 'ignoreGhsas:');
  if (start === -1) {
    return [];
  }
  const ids = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) {
      break;
    }
    const match = GHSA_ITEM.exec(line);
    if (match !== null) {
      ids.push(match[1]);
    }
  }
  return ids;
}

/**
 * Problems as messages; none means the exceptions are in order. `today` and `expires` are
 * `YYYY-MM-DD` (UTC), which compare correctly as strings; the expiry day itself still passes.
 */
export function findProblems({ ignored, exceptions, today }) {
  const listed = new Set(exceptions.map((exception) => exception.ghsa));
  const ignoredSet = new Set(ignored);
  const undated = ignored
    .filter((ghsa) => !listed.has(ghsa))
    .map(
      (ghsa) =>
        `${ghsa} is ignored in ${WORKSPACE_FILE} but has no entry with an expiry date in ${EXCEPTIONS_FILE}.`,
    );
  const stale = exceptions
    .filter((exception) => !ignoredSet.has(exception.ghsa))
    .map(
      (exception) =>
        `${exception.ghsa} is in ${EXCEPTIONS_FILE} but no longer ignored in ${WORKSPACE_FILE}; remove the entry.`,
    );
  const dated = exceptions
    .filter((exception) => ignoredSet.has(exception.ghsa))
    .flatMap((exception) => expiryProblem(exception, today));
  return [...undated, ...stale, ...dated];
}

function expiryProblem(exception, today) {
  if (!ISO_DATE.test(exception.expires)) {
    return [`${exception.ghsa} has an invalid expiry "${exception.expires}" (use YYYY-MM-DD).`];
  }
  if (today > exception.expires) {
    return [
      `${exception.ghsa} (${exception.package}) expired on ${exception.expires}: revisit it ` +
        `(${exception.followUp}). Fix the dependency and remove the exception, or renew it with ` +
        `a new date and reason.`,
    ];
  }
  return [];
}

function main() {
  const exceptions = JSON.parse(readFileSync(EXCEPTIONS_FILE, 'utf8'));
  const ignored = ignoredGhsasFromWorkspace(readFileSync(WORKSPACE_FILE, 'utf8'));
  const today = new Date().toISOString().slice(0, 10);
  const problems = findProblems({ ignored, exceptions, today });
  if (problems.length > 0) {
    problems.forEach((problem) => {
      process.stderr.write(`::error::${problem}\n`);
    });
    process.exit(1);
  }
  process.stdout.write(
    `Audit exceptions OK (${String(exceptions.length)} accepted, none expired).\n`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
