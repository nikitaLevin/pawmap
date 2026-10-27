import { describe, expect, it } from 'vitest';

import { SnakeNamingStrategy } from './snake-naming-strategy.js';

describe('SnakeNamingStrategy', () => {
  const strategy = new SnakeNamingStrategy();

  it('derives snake_case table names from entity class names', () => {
    expect(strategy.tableName('RefreshToken', undefined)).toBe('refresh_token');
  });

  it('keeps an explicitly specified table name', () => {
    expect(strategy.tableName('RefreshToken', 'refresh_tokens')).toBe('refresh_tokens');
  });

  it('derives snake_case column names from camelCase properties', () => {
    expect(strategy.columnName('emailVerifiedAt', '', [])).toBe('email_verified_at');
  });

  it('keeps an explicitly specified column name', () => {
    expect(strategy.columnName('emailVerifiedAt', 'verified_on', [])).toBe('verified_on');
  });

  it('prefixes embedded columns with their snake_case embedded path', () => {
    expect(strategy.columnName('zipCode', '', ['homeAddress'])).toBe('home_address_zip_code');
  });

  it('names join columns after the relation and the referenced column', () => {
    expect(strategy.joinColumnName('owner', 'id')).toBe('owner_id');
  });

  it('names join tables after both tables and the owning property', () => {
    expect(strategy.joinTableName('users', 'dogs', 'favouriteDogs', 'fans')).toBe(
      'users_favourite_dogs_dogs',
    );
  });

  it('names join table columns after the table and the referenced column', () => {
    expect(strategy.joinTableColumnName('users', 'id')).toBe('users_id');
    expect(strategy.joinTableColumnName('users', 'id', 'userUuid')).toBe('users_user_uuid');
  });

  it('keeps relation property names unchanged', () => {
    expect(strategy.relationName('ownerProfile')).toBe('ownerProfile');
  });
});
