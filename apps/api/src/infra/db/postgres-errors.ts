import { QueryFailedError } from 'typeorm';

/** SQLSTATE 23505. */
const UNIQUE_VIOLATION = '23505';

/** SQLSTATE 23503. */
const FOREIGN_KEY_VIOLATION = '23503';

function hasSqlState(error: unknown, code: string): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const driverError: unknown = error.driverError;
  return (
    typeof driverError === 'object' &&
    driverError !== null &&
    'code' in driverError &&
    driverError.code === code
  );
}

/** True when `error` is Postgres rejecting a row because of a unique constraint or index. */
export function isUniqueViolation(error: unknown): boolean {
  return hasSqlState(error, UNIQUE_VIOLATION);
}

/** True when `error` is Postgres rejecting a row whose foreign key points at no row. */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasSqlState(error, FOREIGN_KEY_VIOLATION);
}
