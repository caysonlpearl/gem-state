import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { withListingTestPostgres } from "./helpers/postgres-test-cluster.mjs";

const migration = await readFile(
  new URL(
    "../supabase/migrations/20261219220000_scope_shipping_defaults_to_managed_checkout.sql",
    import.meta.url,
  ),
  "utf8",
);

test(
  "direct-contact classifieds retain independent shipping rules",
  {
    skip: process.env.BLUEBIRD_DELETION_PG !== "1",
  },
  async () =>
    withListingTestPostgres(async (connect) => {
      const db = await connect();
      await db.query(`
    CREATE TABLE products (id int PRIMARY KEY, created_by int, status text);
    CREATE TABLE product_variants (id int PRIMARY KEY, product_id int, sku_label text);
    CREATE TABLE asks (product_id int, variant_id int, seller_id int, price_cents int,
                       in_hand boolean DEFAULT true, is_demo boolean DEFAULT false, ship_by_days int);
    CREATE TABLE seller_profiles (user_id int, default_handling_days smallint,
                                  default_shipping_method text, status text);
    CREATE OR REPLACE FUNCTION public.apply_seller_shipping_defaults() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public, pg_temp
    AS $fixture$
    DECLARE handling_days smallint; shipping_method text;
    BEGIN
      IF NEW.in_hand AND NOT NEW.is_demo THEN
        SELECT sp.default_handling_days, sp.default_shipping_method
          INTO handling_days, shipping_method
          FROM public.seller_profiles sp
          WHERE sp.user_id = NEW.seller_id AND sp.status = 'active';
        IF handling_days IS NULL OR shipping_method IS NULL THEN
          RAISE EXCEPTION 'Choose shipping method and handling time in your seller profile before listing';
        END IF;
        NEW.ship_by_days := handling_days;
      END IF;
      RETURN NEW;
    END
    $fixture$;
    CREATE TRIGGER asks_apply_seller_shipping_defaults BEFORE INSERT ON asks
      FOR EACH ROW EXECUTE FUNCTION apply_seller_shipping_defaults();
    INSERT INTO products VALUES (1, 10, 'pending_review'), (2, 10, 'published');
    INSERT INTO product_variants VALUES (1, 1, 'Classified item'), (2, 2, 'Collectible');
  `);
      const add = (product, seller, price) =>
        db.query(
          "insert into asks (product_id,variant_id,seller_id,price_cents) values($1,$1,$2,$3) returning ship_by_days",
          [product, seller, price],
        );
      await assert.rejects(add(1, 10, 0), /Choose shipping method/);
      await db.query(migration);
      await db.query(migration);
      await assert.rejects(add(1, 10, 0), /Choose shipping method/);
      await db.query("select set_config('parkvault.trusted_operation','on',false)");
      assert.equal((await add(1, 10, 0)).rows[0].ship_by_days, 7);
      assert.equal((await add(1, 10, 100)).rows[0].ship_by_days, 7);
      await assert.rejects(add(1, 11, 100), /Choose shipping method/);
      await assert.rejects(add(2, 10, 100), /Choose shipping method/);
      await db.query("insert into seller_profiles values(10, 3, 'carrier', 'active')");
      assert.equal((await add(2, 10, 100)).rows[0].ship_by_days, 3);
    }),
);
