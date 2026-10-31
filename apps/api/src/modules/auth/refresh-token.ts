/** A stored refresh token, without its hash (callers look tokens up by hash, never read it). */
export interface RefreshToken {
  readonly id: string;
  readonly userId: string;
  /** Every token rotated from one login shares the family; reuse revokes the family. */
  readonly familyId: string;
  readonly expiresAt: Date;
  /** Set when the token is rotated or its family is revoked. */
  readonly revokedAt: Date | null;
  /** The token this one was rotated into; `null` while live or when revoked with its family. */
  readonly replacedById: string | null;
  /** When this rotated token earned its one grace-window sibling (F8). */
  readonly graceUsedAt: Date | null;
  /** The token this one was rotated or graced from; `null` for the first token of a login. */
  readonly parentId: string | null;
}

export interface NewRefreshToken {
  readonly id: string;
  readonly userId: string;
  readonly familyId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly parentId: string | null;
}
