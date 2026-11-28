import { Migration } from '@mikro-orm/migrations';

export class Migration20261128154555_b2g_clients extends Migration {

  override name = 'Migration20261128154555';

  override up(): void | Promise<void> {
    this.addSql(`create table "b2g_clients_buyers" ("id" uuid not null default gen_random_uuid(), "tenant_id" uuid not null, "organization_id" uuid not null, "name" text not null, "nip" text not null, "regon" text null, "street" text null, "postal_code" text null, "city" text null, "country_code" text not null default 'PL', "email" text null, "phone" text null, "notes" text null, "is_active" boolean not null default true, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, primary key ("id"));`);
    this.addSql(`create index "b2g_clients_buyers_scope_idx" on "b2g_clients_buyers" ("tenant_id", "organization_id", "deleted_at");`);
    this.addSql(`create unique index "b2g_clients_buyers_nip_scope_unique" on "b2g_clients_buyers" ("tenant_id", "organization_id", "nip") where "deleted_at" is null;`);

    this.addSql(`create table "b2g_clients_recipients" ("id" uuid not null default gen_random_uuid(), "tenant_id" uuid not null, "organization_id" uuid not null, "buyer_id" uuid not null, "name" text not null, "kind" text not null default 'office', "regon" text null, "street" text null, "postal_code" text null, "city" text null, "email" text null, "phone" text null, "notes" text null, "is_active" boolean not null default true, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, primary key ("id"));`);
    this.addSql(`create index "b2g_clients_recipients_buyer_idx" on "b2g_clients_recipients" ("tenant_id", "organization_id", "buyer_id");`);
    this.addSql(`create index "b2g_clients_recipients_scope_idx" on "b2g_clients_recipients" ("tenant_id", "organization_id", "deleted_at");`);
  }

}
