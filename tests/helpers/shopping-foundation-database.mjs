import { readFileSync } from "node:fs";
import { shoppingDatabaseFixture } from "./shopping-database.mjs";

export async function shoppingFoundationDatabase() {
  const fixture = await shoppingDatabaseFixture();
  const { db } = fixture;
  await db.exec(`
    alter table public.notifications add column created_at timestamptz not null default now();
    alter table public.conversations add column seller_id uuid;
    create table public.mobile_account_deletions(user_id uuid primary key);
    create table public.conversation_messages(
      id uuid primary key default gen_random_uuid(),
      conversation_id uuid not null,
      sender_id uuid not null,
      created_at timestamptz not null default now()
    );
  `);
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261219235000_shopping_delivery_and_outcome_evidence.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  return fixture;
}
