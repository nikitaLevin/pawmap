import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  auditProblems,
  blockingAdvisories,
  exceptionProblems,
  ignoreSettingProblems,
} from './audit-prod.mjs';

const TODAY = '2026-12-14';
const EXCEPTION = {
  ghsa: 'GHSA-c4qx-w738-7hr3',
  package: '@graphql-tools/utils',
  expires: '2027-03-01',
  reason: 'Capped by @apollo/server 5; not reachable.',
  followUp: 'PLAN §9.1 F12',
};
const HIGH = { ghsa: 'GHSA-c4qx-w738-7hr3', severity: 'high', module: '@graphql-tools/utils' };
const CRITICAL = { ghsa: 'GHSA-aaaa-bbbb-cccc', severity: 'critical', module: 'left-pad' };
const MODERATE = { ghsa: 'GHSA-mfr8-8qww-v76h', severity: 'moderate', module: 'next' };

describe('exceptionProblems', () => {
  it('accepts a complete, dated entry within the horizon', () => {
    assert.deepEqual(exceptionProblems([EXCEPTION], TODAY), []);
  });

  it('still accepts it on its expiry date, the last day it is valid', () => {
    assert.deepEqual(exceptionProblems([EXCEPTION], '2027-03-01'), []);
  });

  it('fails the day after the expiry date and says what to revisit', () => {
    const [problem, ...rest] = exceptionProblems([EXCEPTION], '2027-03-02');

    assert.deepEqual(rest, []);
    assert.match(problem, /GHSA-c4qx-w738-7hr3 .*expired on 2027-03-01/);
    assert.match(problem, /PLAN §9\.1 F12/);
  });

  it('refuses an expiry more than 120 days ahead, so a renewal cannot park it for years', () => {
    const problems = exceptionProblems([{ ...EXCEPTION, expires: '2027-04-14' }], TODAY);

    assert.deepEqual(problems, [
      'GHSA-c4qx-w738-7hr3 expires 2027-04-14, more than 120 days after today; pick a closer date.',
    ]);
  });

  for (const [label, expires] of [
    ['not a date', 'March 2027'],
    ['an impossible date', '2027-02-31'],
  ]) {
    it(`refuses an expiry that is ${label}`, () => {
      assert.deepEqual(exceptionProblems([{ ...EXCEPTION, expires }], TODAY), [
        `GHSA-c4qx-w738-7hr3 has an invalid expiry "${expires}" (use a real YYYY-MM-DD date).`,
      ]);
    });
  }

  it('refuses an entry without a proper GHSA id, package, reason or follow-up', () => {
    const problems = exceptionProblems(
      [{ ...EXCEPTION, ghsa: 'CVE-2026-1', reason: ' ', package: undefined, followUp: '' }],
      TODAY,
    );

    assert.deepEqual(problems, [
      'An entry in .github/audit-exceptions.json needs "ghsa" (a GHSA id), "package", "reason" and "followUp": {"ghsa":"CVE-2026-1","expires":"2027-03-01","reason":" ","followUp":""}',
    ]);
  });

  it('refuses the same advisory twice', () => {
    assert.deepEqual(exceptionProblems([EXCEPTION, EXCEPTION], TODAY), [
      'GHSA-c4qx-w738-7hr3 is listed twice in .github/audit-exceptions.json.',
    ]);
  });
});

describe('blockingAdvisories', () => {
  it('lets moderate and lower through', () => {
    assert.deepEqual(blockingAdvisories([MODERATE], [], TODAY), []);
  });

  it('blocks a high or critical advisory without an exception', () => {
    assert.deepEqual(blockingAdvisories([HIGH, CRITICAL], [], TODAY), [
      'GHSA-c4qx-w738-7hr3 (high, @graphql-tools/utils) has no exception: fix it, or add a dated entry to .github/audit-exceptions.json.',
      'GHSA-aaaa-bbbb-cccc (critical, left-pad) has no exception: fix it, or add a dated entry to .github/audit-exceptions.json.',
    ]);
  });

  it('accepts a high advisory with a valid exception', () => {
    assert.deepEqual(blockingAdvisories([HIGH], [EXCEPTION], TODAY), []);
  });

  it('blocks it again once the exception has expired', () => {
    assert.equal(blockingAdvisories([HIGH], [EXCEPTION], '2027-03-02').length, 1);
  });

  it('flags an exception whose advisory is gone, so stale entries are removed', () => {
    assert.deepEqual(blockingAdvisories([], [EXCEPTION], TODAY), [
      'GHSA-c4qx-w738-7hr3 no longer appears in the audit; remove it from .github/audit-exceptions.json.',
    ]);
  });
});

describe('ignoreSettingProblems', () => {
  it('passes files without pnpm audit ignore settings', () => {
    assert.deepEqual(
      ignoreSettingProblems({
        'pnpm-workspace.yaml': 'packages:\n  - apps/*\n',
        'package.json': '{"name":"pawmap"}',
      }),
      [],
    );
  });

  for (const [file, text] of [
    ['pnpm-workspace.yaml', 'auditConfig:\n  ignoreGhsas: [GHSA-aaaa-bbbb-cccc]\n'],
    ['pnpm-workspace.yaml', 'auditConfig:\n# note\n  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc\n'],
    ['pnpm-workspace.yaml', 'auditConfig:\n  ignoreCves:\n    - CVE-2026-1\n'],
    ['package.json', '{"pnpm":{"auditConfig":{"ignoreCves":["CVE-2026-1"]}}}'],
    ['.npmrc', 'audit-config.ignore-ghsas=GHSA-aaaa-bbbb-cccc\n'],
  ]) {
    it(`refuses an audit ignore setting in ${file}, which would skip the dated list`, () => {
      assert.deepEqual(ignoreSettingProblems({ [file]: text }), [
        `${file} configures pnpm audit ignores; list exceptions only in .github/audit-exceptions.json.`,
      ]);
    });
  }
});

describe('auditProblems', () => {
  it('reads advisories from pnpm audit --json', () => {
    const json = JSON.stringify({
      advisories: {
        1: { github_advisory_id: HIGH.ghsa, severity: 'high', module_name: HIGH.module },
        2: { github_advisory_id: MODERATE.ghsa, severity: 'moderate', module_name: 'next' },
      },
    });

    assert.deepEqual(auditProblems(json, [EXCEPTION], TODAY), []);
  });

  it('fails closed when the audit output is not what it expects', () => {
    assert.deepEqual(auditProblems('ERR_PNPM_AUDIT_BAD_RESPONSE', [EXCEPTION], TODAY), [
      'Could not read the output of pnpm audit --prod --json; failing closed.',
    ]);
  });
});
