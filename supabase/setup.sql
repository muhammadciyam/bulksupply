-- Bulk Supply: Supabase setup snippets
-- Run in Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run more than once: every statement skips what already exists.

-- 1) Storage bucket for customer payment slips (private).
--    The app uses it via the server secret key, so no extra RLS policies are needed.
insert into storage.buckets (id, name, public)
values ('payment-slips', 'payment-slips', false)
on conflict (id) do nothing;

-- 2) Storage bucket for product photos, product videos and banners (public).
--    Already exists in the current project; kept here for setting up a new one.
insert into storage.buckets (id, name, public)
values ('public-uploads', 'public-uploads', true)
on conflict (id) do nothing;

-- 3) Mark existing Prisma migrations as already applied.
--    The tables already exist, but Prisma's history table is empty, so
--    "prisma migrate deploy/dev" would otherwise try to recreate everything.
--    Checksums are the SHA-256 of each prisma/migrations/*/migration.sql file.
--    Only rows that are missing are added.
insert into "_prisma_migrations"
  (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
select v.* from (values
  (gen_random_uuid()::text, '1a50922d89a601f7e08a79264cbe7ae9b63146d4aa5bae3e683c6c1f84da8dc6', now(), '20260730213734_init_postgres', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, '83cde60eb4f6edc65a7dc07c7afbfa669b2181e27abe51dd96acc44a10516be9', now(), '20260731102600_add_category_subcategories', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, '138a6a23e88747d67c4b0b1a867e57e79f0073bd888da7794677c13e4bc721c5', now(), '20260731173512_add_unit_cost_price', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, '8ba6d07f8af317c261e571f89edd17bcb1084322e3481da073a16cce398dbde4', now(), '20260731182514_add_purchase_invoices', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, 'f65ada6a9fae0461639c4fbdf44442895f60529a38d73913931caf242ec26faf', now(), '20260731191213_add_unit_selling_price_gst', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, '97f6fb31e0d6643159141218397b5544df2017de9a90a87db16afc60fc7f1da2', now(), '20260731193224_add_unit_gst_rate_and_cost_inc_gst', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, 'd8a9a1395c63cd586dcb10852831fa6075dc31d42380f07ca2e5c8d3fe2abc78', now(), '20260731195040_add_gst_percent_setting', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, 'f21b1f0d8980f8cd9e90cb25b297cb33d338cbf1b58f84af632ca2f2604f0c0a', now(), '20260731210000_add_theme_color_setting', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, 'bc839e3fb01dadce742e2d2ac29874637018b9e3876e3f2cea820da56123308c', now(), '20260731211619_add_business_details', null::text, null::timestamptz, now(), 1),
  (gen_random_uuid()::text, '4bf1ea7a38bf7eb9e5db9d291d6e1b09e7acd71a7f09a29f09196102e41d6aff', now(), '20261207120000_product_video_and_image_variants', null::text, null::timestamptz, now(), 1)
) as v(id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
where not exists (
  select 1 from "_prisma_migrations" p where p.migration_name = v.migration_name
);

-- Check: should list 10 migrations and both buckets.
select migration_name from "_prisma_migrations" order by migration_name;
select id, public from storage.buckets;
