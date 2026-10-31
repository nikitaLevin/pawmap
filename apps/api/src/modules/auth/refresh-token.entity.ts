import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';

import { UserEntity } from '../users/user.entity.js';

/**
 * `refresh_tokens` (PLAN §4): one row per issued refresh token. Only the SHA-256 of the opaque
 * token is stored, so a database leak yields no usable sessions.
 */
@Entity('refresh_tokens')
export class RefreshTokenEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Index()
  @Column('uuid')
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity>;

  /** The rotation chain started by one login. Reuse of a rotated token revokes all of it. */
  @Index()
  @Column('uuid')
  familyId!: string;

  @Column('text', { unique: true })
  tokenHash!: string;

  @Column('timestamptz')
  expiresAt!: Date;

  @Column('timestamptz', { nullable: true })
  revokedAt!: Date | null;

  /** The token this one was rotated into; `null` while live or after a family revocation. */
  @Column('uuid', { nullable: true })
  replacedById!: string | null;

  @ManyToOne(() => RefreshTokenEntity, { nullable: true })
  @JoinColumn({ name: 'replaced_by_id' })
  replacedBy!: Relation<RefreshTokenEntity> | null;

  /**
   * The token this one was rotated or graced from. A graced token has two children; rotating
   * either revokes the other (F8).
   */
  @Index()
  @Column('uuid', { nullable: true })
  parentId!: string | null;

  @ManyToOne(() => RefreshTokenEntity, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'parent_id' })
  parent!: Relation<RefreshTokenEntity> | null;

  /** Set when a re-presentation inside the grace window got a sibling; allowed once (F8). */
  @Column('timestamptz', { nullable: true })
  graceUsedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
