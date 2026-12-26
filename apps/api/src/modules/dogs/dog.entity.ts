import {
  DOG_SIZES,
  DOG_SOCIABILITY,
  type DogSize,
  type DogSociability,
} from '@pawmap/shared-types';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';

import { UserEntity } from '../users/user.entity.js';

/**
 * `dogs` (PLAN §4). Persistence only: the repository maps it to the {@link Dog} domain type,
 * and GraphQL has its own `DogModel`, so neither the owner relation nor `photo_key` can reach
 * the schema by accident.
 */
@Entity('dogs')
export class DogEntity {
  /** UUIDv7, assigned by the repository (time-sortable for cursors). */
  @PrimaryColumn('uuid')
  id!: string;

  /**
   * The owner's id as a plain column, so queries filter and group by it without loading the
   * user. `owner` below maps the same column as the relation.
   */
  @Index()
  @Column('uuid')
  ownerId!: string;

  /**
   * Many dogs to one owner. `ON DELETE CASCADE`: deleting an account hard-deletes its dogs
   * (GDPR, PLAN §4). Never loaded by the repository; it exists for the foreign key.
   * `Relation<>` avoids the ESM circular-import problem (CLAUDE.md).
   */
  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE', nullable: false })
  @JoinColumn({ name: 'owner_id' })
  owner!: Relation<UserEntity>;

  @Column('varchar', { length: 40 })
  name!: string;

  /** A value from the shared BREEDS list, validated in the app. */
  @Column('varchar', { length: 60 })
  breed!: string;

  /** `YYYY-MM-DD` (pg returns `date` as a string, so no time-zone shift). */
  @Column('date', { nullable: true })
  birthDate!: string | null;

  @Column({ type: 'enum', enum: DOG_SIZES, enumName: 'dog_size' })
  size!: DogSize;

  /** Values from the shared TEMPERAMENTS list, validated in the app. */
  @Column('text', { array: true, default: () => "'{}'" })
  temperament!: string[];

  @Column({ type: 'enum', enum: DOG_SOCIABILITY, enumName: 'dog_sociability' })
  sociability!: DogSociability;

  /** Object storage key of the photo (step 11). */
  @Column('text', { nullable: true })
  photoKey!: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
