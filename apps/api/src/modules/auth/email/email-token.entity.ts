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

import { UserEntity } from '../../users/user.entity.js';
import { EMAIL_TOKEN_PURPOSES, type EmailTokenPurpose } from './email-token.js';

/**
 * `email_tokens` (PLAN §4): single-use, short-lived verification and reset tokens. The emailed
 * link carries `<id>.<secret>`; only the SHA-256 of the secret is stored.
 */
@Entity('email_tokens')
@Index(['userId', 'purpose'])
export class EmailTokenEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column('uuid')
  userId!: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity>;

  @Column({ type: 'enum', enum: EMAIL_TOKEN_PURPOSES, enumName: 'email_token_purpose' })
  purpose!: EmailTokenPurpose;

  @Column('text', { unique: true })
  tokenHash!: string;

  @Column('timestamptz')
  expiresAt!: Date;

  /** Set atomically on consume, or when a newer token of the same purpose replaces this one. */
  @Column('timestamptz', { nullable: true })
  usedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}
