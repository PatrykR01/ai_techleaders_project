import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'

/**
 * Expert / Prelegent profile. Tenant/organization owned, user-editable (optimistic
 * locking via `updated_at`), soft-deleted.
 *
 * `email` and `phone` are personal data of a natural person and are encrypted at rest
 * (see `encryption.ts`): they are never sorted, filtered or exported in bulk.
 */
@Entity({ tableName: 'experts_experts' })
@Index({ name: 'experts_experts_scope_idx', properties: ['tenantId', 'organizationId', 'deletedAt'] })
export class Expert {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Property({ name: 'organization_id', type: 'uuid' })
  organizationId!: string

  @Property({ name: 'display_name', type: 'text' })
  displayName!: string

  /** e.g. "dr", "mec.", "r.pr." */
  @Property({ name: 'academic_title', type: 'text', nullable: true })
  academicTitle?: string | null

  @Property({ type: 'text', nullable: true })
  email?: string | null

  @Property({ type: 'text', nullable: true })
  phone?: string | null

  @Property({ type: 'text', nullable: true })
  bio?: string | null

  @Property({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean = true

  @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
  createdAt: Date = new Date()

  @Property({ name: 'updated_at', type: Date, onUpdate: () => new Date() })
  updatedAt: Date = new Date()

  @Property({ name: 'deleted_at', type: Date, nullable: true })
  deletedAt?: Date | null
}

/**
 * Filterable specialization index for experts (same-module child rows keyed by the
 * scalar `expert_id`). Replaced as a set by the expert commands; never edited directly.
 */
@Entity({ tableName: 'experts_expert_specializations' })
@Index({ name: 'experts_expert_specializations_lookup_idx', properties: ['tenantId', 'organizationId', 'code'] })
@Unique({ name: 'experts_expert_specializations_expert_code_unique', properties: ['expertId', 'code'] })
export class ExpertSpecialization {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Property({ name: 'organization_id', type: 'uuid' })
  organizationId!: string

  @Property({ name: 'expert_id', type: 'uuid' })
  expertId!: string

  /** One of `EXPERT_SPECIALIZATIONS` (see `data/validators.ts`). */
  @Property({ type: 'text' })
  code!: string

  @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
  createdAt: Date = new Date()
}
