import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { findProblems, ignoredGhsasFromWorkspace } from './check-audit-exceptions.mjs';

const EXCEPTION = {
  ghsa: 'GHSA-c4qx-w738-7hr3',
  package: '@graphql-tools/utils',
  expires: '2027-03-01',
  reason: 'Capped by @apollo/server 5; not reachable.',
  followUp: 'PLAN §9.1 F12',
};

describe('findProblems', () => {
  it('accepts an exception that is listed in both places and not expired', () => {
    const problems = findProblems({
      ignored: ['GHSA-c4qx-w738-7hr3'],
      exceptions: [EXCEPTION],
      today: '2026-12-14',
    });

    assert.deepEqual(problems, []);
  });

  it('still accepts it on its expiry date, the last day it is valid', () => {
    const problems = findProblems({
      ignored: ['GHSA-c4qx-w738-7hr3'],
      exceptions: [EXCEPTION],
      today: '2027-03-01',
    });

    assert.deepEqual(problems, []);
  });

  it('fails the day after the expiry date and says what to revisit', () => {
    const problems = findProblems({
      ignored: ['GHSA-c4qx-w738-7hr3'],
      exceptions: [EXCEPTION],
      today: '2027-03-02',
    });

    assert.equal(problems.length, 1);
    assert.match(problems[0], /GHSA-c4qx-w738-7hr3 .*expired on 2027-03-01/);
    assert.match(problems[0], /PLAN §9\.1 F12/);
  });

  it('fails when pnpm ignores an advisory that has no dated exception', () => {
    const problems = findProblems({
      ignored: ['GHSA-c4qx-w738-7hr3', 'GHSA-aaaa-bbbb-cccc'],
      exceptions: [EXCEPTION],
      today: '2026-12-14',
    });

    assert.deepEqual(problems, [
      'GHSA-aaaa-bbbb-cccc is ignored in pnpm-workspace.yaml but has no entry with an expiry date in .github/audit-exceptions.json.',
    ]);
  });

  it('fails when an exception is no longer ignored, so stale entries are removed', () => {
    const problems = findProblems({ ignored: [], exceptions: [EXCEPTION], today: '2026-12-14' });

    assert.deepEqual(problems, [
      'GHSA-c4qx-w738-7hr3 is in .github/audit-exceptions.json but no longer ignored in pnpm-workspace.yaml; remove the entry.',
    ]);
  });

  it('fails on an expiry that is not a YYYY-MM-DD date instead of never expiring', () => {
    const problems = findProblems({
      ignored: ['GHSA-c4qx-w738-7hr3'],
      exceptions: [{ ...EXCEPTION, expires: 'March 2027' }],
      today: '2026-12-14',
    });

    assert.deepEqual(problems, [
      'GHSA-c4qx-w738-7hr3 has an invalid expiry "March 2027" (use YYYY-MM-DD).',
    ]);
  });
});

describe('ignoredGhsasFromWorkspace', () => {
  it('reads the GHSA ids listed under auditConfig.ignoreGhsas, ignoring comments', () => {
    const workspace = [
      'packages:',
      '  - apps/*',
      'auditConfig:',
      '  ignoreGhsas:',
      '    # GHSA-zzzz-zzzz-zzzz mentioned in a comment only',
      '    - GHSA-c4qx-w738-7hr3',
      "    - 'GHSA-aaaa-bbbb-cccc'",
      'overrides:',
      '  browserslist: 4.29.4',
    ].join('\n');

    assert.deepEqual(ignoredGhsasFromWorkspace(workspace), [
      'GHSA-c4qx-w738-7hr3',
      'GHSA-aaaa-bbbb-cccc',
    ]);
  });

  it('returns an empty list when nothing is ignored', () => {
    assert.deepEqual(ignoredGhsasFromWorkspace('packages:\n  - apps/*\n'), []);
  });
});
