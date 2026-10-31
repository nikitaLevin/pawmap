import { QueryFailedError } from 'typeorm';

/** SQLSTATE 23505. */
const UNIQUE_VIOLATION = '23505';

/** True when `error` is Postgres rejecting a row because of a unique constraint or index. */
export function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const driverError: unknown = error.driverError;
  return (
    typeof driverError === 'object' &&
    driverError !== null &&
    'code' in driverError &&
    driverError.code === UNIQUE_VIOLATION
  );
}
