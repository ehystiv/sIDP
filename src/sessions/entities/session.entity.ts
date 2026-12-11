import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { ApiHideProperty, ApiProperty } from '@nestjs/swagger';
import { Exclude } from 'class-transformer';
import { User } from 'src/users/entities/user.entity';

/**
 * One signed-in device. Each session holds the hash of its current refresh
 * token; access and refresh tokens carry the session id (`sid`) so a session
 * can be revoked on its own, and revocation is checked on every request.
 */
@Entity()
export class Session {
  @ApiProperty()
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ApiHideProperty()
  @Index()
  @Column({ type: 'uuid' })
  userId!: string;

  @ApiHideProperty()
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user?: User;

  @ApiHideProperty()
  @Exclude()
  @Column({ type: 'varchar', length: 64 })
  refreshTokenHash!: string;

  /** Hash of the token replaced by the last rotation (see REUSE_GRACE_MS). */
  @ApiHideProperty()
  @Exclude()
  @Column({ type: 'varchar', length: 64, nullable: true })
  previousRefreshTokenHash!: string | null;

  @ApiHideProperty()
  @Exclude()
  @Column({ type: 'timestamp', nullable: true })
  rotatedAt!: Date | null;

  @ApiProperty({ required: false, nullable: true })
  @Column({ type: 'varchar', length: 512, nullable: true })
  userAgent!: string | null;

  @ApiProperty({ required: false, nullable: true })
  @Column({ type: 'varchar', length: 64, nullable: true })
  ip!: string | null;

  @ApiProperty()
  @CreateDateColumn()
  createdAt!: Date;

  @ApiProperty()
  @Column({ type: 'timestamp' })
  lastUsedAt!: Date;

  @ApiProperty()
  @Column({ type: 'timestamp' })
  expiresAt!: Date;

  @ApiProperty({ required: false, nullable: true })
  @Column({ type: 'timestamp', nullable: true })
  revokedAt!: Date | null;
}
