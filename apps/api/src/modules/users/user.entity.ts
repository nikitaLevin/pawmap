import { USER_ROLES, type UserRole } from '@pawmap/shared-types';
import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * `users` (PLAN §4). Persistence only: repositories map it to the {@link User} domain type,
 * so columns such as `password_hash` cannot leak into an API response.
 */
@Entity('users')
export class UserEntity {
  /** UUIDv7, assigned by the repository (time-sortable for cursors). */
  @PrimaryColumn('uuid')
  id!: string;

  /** citext: unique regardless of case. The API also stores it lower-cased. */
  @Column('citext', { unique: true })
  email!: string;

  @Column('timestamptz', { nullable: true })
  emailVerifiedAt!: Date | null;

  /** argon2id. */
  @Column('text')
  passwordHash!: string;

  @Column({ type: 'enum', enum: USER_ROLES, enumName: 'user_role', default: 'user' })
  role!: UserRole;

  @Column('boolean', { default: false })
  isDemo!: boolean;

  @Column('varchar', { length: 50 })
  displayName!: string;

  @Column('varchar', { length: 500, nullable: true })
  bio!: string | null;

  /** Values from the shared INTERESTS list, validated in the app. */
  @Column('text', { array: true, default: () => "'{}'" })
  interests!: string[];

  /** Object storage key of the avatar (step 11). */
  @Column('text', { nullable: true })
  avatarKey!: string | null;

  /** When the user consented to walk mode (GDPR record, step 16). */
  @Column('timestamptz', { nullable: true })
  consentedLocationAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
