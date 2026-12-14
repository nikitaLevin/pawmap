// The production dependency audit (CI job `audit`, or `pnpm audit:prod`). It runs
// `pnpm audit --prod --json` without any pnpm-level ignores and fails on every high or critical
// advisory, except those listed in .github/audit-exceptions.json with a reason, a follow-up and
// an expiry date at most 120 days ahead. That file is the only way to accept an advisory: pnpm's
// own ignore settings are refused, so nothing can be accepted without a date. No dependencies,
// so it runs without an install.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const EXCEPTIONS_FILE = '.github/audit-exceptions.json';
const SETTINGS_FILES = ['pnpm-workspace.yaml', 'package.json', '.npmrc'];
const BLOCKING_SEVERITIES = new Set(['high', 'critical']);
const MAX_HORIZON_DAYS = 120;
const MS_PER_DAY = 86_400_000;
const GHSA_ID = /^GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** pnpm's audit ignore settings, in YAML, JSON or .npmrc spelling. */
const IGNORE_SETTING = /audit-?config|ignore-?ghsas|ignore-?cves/i;

function isFilledString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/** A real calendar date in `YYYY-MM-DD` (so `2027-02-31` is refused). */
function isRealDate(text) {
  if (typeof text !== 'string' || !ISO_DATE.test(text)) {
    return false;
  }
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text;
}

function addDays(isoDate, days) {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

function entryProblem(entry, today) {
  const complete =
    GHSA_ID.test(entry.ghsa ?? '') &&
    isFilledString(entry.package) &&
    isFilledString(entry.reason) &&
    isFilledString(entry.followUp);
  if (!complete) {
    return `An entry in ${EXCEPTIONS_FILE} needs "ghsa" (a GHSA id), "package", "reason" and "followUp": ${JSON.stringify(entry)}`;
  }
  if (!isRealDate(entry.expires)) {
    return `${entry.ghsa} has an invalid expiry "${String(entry.expires)}" (use a real YYYY-MM-DD date).`;
  }
  if (today > entry.expires) {
    return (
      `${entry.ghsa} (${entry.package}) expired on ${entry.expires}: revisit it (${entry.followUp}). ` +
      'Fix the dependency and remove the entry, or renew it with a new date and reason.'
    );
  }
  if (entry.expires > addDays(today, MAX_HORIZON_DAYS)) {
    return `${entry.ghsa} expires ${entry.expires}, more than ${String(MAX_HORIZON_DAYS)} days after today; pick a closer date.`;
  }
  return undefined;
}

/** Problems with the exception list itself. `today` is `YYYY-MM-DD` in UTC; the expiry day passes. */
export function exceptionProblems(exceptions, today) {
  const seen = new Set();
  const problems = [];
  for (const entry of exceptions) {
    if (seen.has(entry.ghsa)) {
      problems.push(`${entry.ghsa} is listed twice in ${EXCEPTIONS_FILE}.`);
      continue;
    }
    seen.add(entry.ghsa);
    const problem = entryProblem(entry, today);
    if (problem !== undefined) {
      problems.push(problem);
    }
  }
  return problems;
}

/**
 * High and critical advisories without a valid exception, plus exceptions whose advisory no
 * longer appears (so the list never keeps stale entries).
 */
export function blockingAdvisories(advisories, exceptions, today) {
  const accepted = new Set(
    exceptions.filter((entry) => entryProblem(entry, today) === undefined).map((e) => e.ghsa),
  );
  const present = new Set(advisories.map((advisory) => advisory.ghsa));
  const unexcepted = advisories
    .filter((advisory) => BLOCKING_SEVERITIES.has(advisory.severity))
    .filter((advisory) => !accepted.has(advisory.ghsa))
    .map(
      (advisory) =>
        `${advisory.ghsa} (${advisory.severity}, ${advisory.module}) has no exception: fix it, or add a dated entry to ${EXCEPTIONS_FILE}.`,
    );
  const stale = exceptions
    .filter((entry) => !present.has(entry.ghsa))
    .map(
      (entry) => `${entry.ghsa} no longer appears in the audit; remove it from ${EXCEPTIONS_FILE}.`,
    );
  return [...unexcepted, ...stale];
}

/** Refuses pnpm's own ignore settings, which would accept an advisory without a date. */
export function ignoreSettingProblems(filesByName) {
  return Object.entries(filesByName)
    .filter(([, text]) => IGNORE_SETTING.test(text))
    .map(
      ([file]) =>
        `${file} configures pnpm audit ignores; list exceptions only in ${EXCEPTIONS_FILE}.`,
    );
}

/** Parses `pnpm audit --json` output; anything unexpected fails closed. */
export function auditProblems(auditJson, exceptions, today) {
  let advisories;
  try {
    const parsed = JSON.parse(auditJson);
    if (typeof parsed?.advisories !== 'object' || parsed.advisories === null) {
      throw new Error('no advisories object');
    }
    advisories = Object.values(parsed.advisories).map((advisory) => ({
      ghsa: String(advisory.github_advisory_id ?? advisory.id),
      severity: String(advisory.severity),
      module: String(advisory.module_name),
    }));
  } catch {
    return ['Could not read the output of pnpm audit --prod --json; failing closed.'];
  }
  return blockingAdvisories(advisories, exceptions, today);
}

function main() {
  const exceptions = JSON.parse(readFileSync(EXCEPTIONS_FILE, 'utf8'));
  const settings = Object.fromEntries(
    SETTINGS_FILES.filter((file) => existsSync(file)).map((file) => [
      file,
      readFileSync(file, 'utf8'),
    ]),
  );
  // pnpm audit exits non-zero whenever it finds anything; the JSON decides here.
  const audit = spawnSync('pnpm', ['audit', '--prod', '--json'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const today = new Date().toISOString().slice(0, 10);
  const problems = [
    ...ignoreSettingProblems(settings),
    ...exceptionProblems(exceptions, today),
    ...auditProblems(audit.stdout, exceptions, today),
  ];
  if (problems.length > 0) {
    problems.forEach((problem) => {
      process.stderr.write(`::error::${problem}\n`);
    });
    process.exit(1);
  }
  process.stdout.write(
    `No unaccepted high or critical advisories (${String(exceptions.length)} accepted until their dates).\n`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
