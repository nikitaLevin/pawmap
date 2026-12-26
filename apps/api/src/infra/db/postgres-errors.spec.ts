import { QueryFailedError } from 'typeorm';
import { describe, expect, it } from 'vitest';

import { isForeignKeyViolation, isUniqueViolation } from './postgres-errors.js';

function queryFailed(driverError: unknown): QueryFailedError {
  return new QueryFailedError('INSERT …', [], driverError as Error);
}

describe('isUniqueViolation', () => {
  it('is true for SQLSTATE 23505', () => {
    expect(isUniqueViolation(queryFailed({ code: '23505' }))).toBe(true);
  });

  it('is false for other query failures', () => {
    expect(isUniqueViolation(queryFailed({ code: '23503' }))).toBe(false);
  });

  it('is false for errors that are not query failures', () => {
    expect(isUniqueViolation(Object.assign(new Error('x'), { code: '23505' }))).toBe(false);
  });
});

describe('isForeignKeyViolation', () => {
  it('recognises SQLSTATE 23503 and nothing else', () => {
    expect(isForeignKeyViolation(queryFailed({ code: '23503' }))).toBe(true);
    expect(isForeignKeyViolation(queryFailed({ code: '23505' }))).toBe(false);
    expect(isForeignKeyViolation(new Error('23503'))).toBe(false);
  });
});
