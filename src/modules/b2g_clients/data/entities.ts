import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'

/**
 * Nabywca — the invoiced public-sector entity (e.g. Gmina / Miasto) identified by NIP.
 *
 * Tenant/organization owned, user-editable (optimistic locking through `updated_at`),
 * soft-deleted. NIP uniqueness is enforced per organization among live rows by a
 * partial unique index; the command layer maps a violation onto a 409.
 */
@Entity({ tableName: 'b2g_clients_buyers' })
@Index({ name: 'b2g_clients_buyers_scope_idx', properties: ['tenantId', 'organizationId', 'deletedAt'] })
@Unique({
  name: 'b2g_clients_buyers_nip_scope_unique',
  expression:
    'create unique index "b2g_clients_buyers_nip_scope_unique" on "b2g_clients_buyers" ("tenant_id", "organization_id", "nip") where "deleted_at" is null',
})
export class Buyer {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Property({ name: 'organization_id', type: 'uuid' })
  organizationId!: string

  @Property({ type: 'text' })
  name!: string

  /** Normalized to 10 digits (no dashes/spaces); checksum validated on input. */
  @Property({ type: 'text' })
  nip!: string

  @Property({ type: 'text', nullable: true })
  regon?: string | null

  @Property({ type: 'text', nullable: true })
  street?: string | null

  @Property({ name: 'postal_code', type: 'text', nullable: true })
  postalCode?: string | null

  @Property({ type: 'text', nullable: true })
  city?: string | null

  @Property({ name: 'country_code', type: 'text', default: 'PL' })
  countryCode: string = 'PL'

  @Property({ type: 'text', nullable: true })
  email?: string | null

  @Property({ type: 'text', nullable: true })
  phone?: string | null

  @Property({ type: 'text', nullable: true })
  notes?: string | null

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
 * Odbiorca — the organizational unit that actually uses the service (Urząd Gminy, MOPS,
 * Szkoła…). Belongs to exactly one Nabywca in the same module, linked by a scalar
 * `buyer_id` validated in commands (same scope, live, active buyer).
 */
@Entity({ tableName: 'b2g_clients_recipients' })
@Index({ name: 'b2g_clients_recipients_scope_idx', properties: ['tenantId', 'organizationId', 'deletedAt'] })
@Index({ name: 'b2g_clients_recipients_buyer_idx', properties: ['tenantId', 'organizationId', 'buyerId'] })
export class Recipient {
  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Property({ name: 'organization_id', type: 'uuid' })
  organizationId!: string

  @Property({ name: 'buyer_id', type: 'uuid' })
  buyerId!: string

  @Property({ type: 'text' })
  name!: string

  /** One of `RECIPIENT_KINDS` (see `data/validators.ts`). */
  @Property({ type: 'text', default: 'office' })
  kind: string = 'office'

  @Property({ type: 'text', nullable: true })
  regon?: string | null

  @Property({ type: 'text', nullable: true })
  street?: string | null

  @Property({ name: 'postal_code', type: 'text', nullable: true })
  postalCode?: string | null

  @Property({ type: 'text', nullable: true })
  city?: string | null

  @Property({ type: 'text', nullable: true })
  email?: string | null

  @Property({ type: 'text', nullable: true })
  phone?: string | null

  @Property({ type: 'text', nullable: true })
  notes?: string | null

  @Property({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean = true

  @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
  createdAt: Date = new Date()

  @Property({ name: 'updated_at', type: Date, onUpdate: () => new Date() })
  updatedAt: Date = new Date()

  @Property({ name: 'deleted_at', type: Date, nullable: true })
  deletedAt?: Date | null
}
