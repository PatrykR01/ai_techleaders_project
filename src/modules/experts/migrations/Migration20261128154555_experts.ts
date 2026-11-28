import { Migration } from '@mikro-orm/migrations';
import { buildEncryptionMapBackfillSql } from '@open-mercato/shared/lib/encryption/migration-backfill';
import { defaultEncryptionMaps } from '../encryption';

export class Migration20261128154555_experts extends Migration {

  override name = 'Migration20261128154555';

  override up(): void | Promise<void> {
    this.addSql(`create table "experts_experts" ("id" uuid not null default gen_random_uuid(), "tenant_id" uuid not null, "organization_id" uuid not null, "display_name" text not null, "academic_title" text null, "email" text null, "phone" text null, "bio" text null, "is_active" boolean not null default true, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, primary key ("id"));`);
    this.addSql(`create index "experts_experts_scope_idx" on "experts_experts" ("tenant_id", "organization_id", "deleted_at");`);

    this.addSql(`create table "experts_expert_specializations" ("id" uuid not null default gen_random_uuid(), "tenant_id" uuid not null, "organization_id" uuid not null, "expert_id" uuid not null, "code" text not null, "created_at" timestamptz not null, primary key ("id"));`);
    this.addSql(`create index "experts_expert_specializations_lookup_idx" on "experts_expert_specializations" ("tenant_id", "organization_id", "code");`);
    this.addSql(`alter table "experts_expert_specializations" add constraint "experts_expert_specializations_expert_code_unique" unique ("expert_id", "code");`);

    // Tenants created before this module was enabled never received the expert PII
    // encryption map; backfill it idempotently so email/phone are never stored as
    // plaintext. Forward-only on purpose (see buildEncryptionMapBackfillSql docs).
    for (const map of defaultEncryptionMaps) {
      this.addSql(buildEncryptionMapBackfillSql(map));
    }
  }

}
