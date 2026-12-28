-- IS THIS DATABASE ACTUALLY UP TO DATE?
--
-- Paste the whole file into the Supabase SQL editor and run it. Every
-- row it returns is something a migration said should exist and the
-- database does not have, named with the file that would create it.
-- No rows is the pass.
--
-- WHY THIS EXISTS. Nothing here records which migrations have run, so
-- "did 0049 ever go in?" has only ever been answerable by guessing.
-- Three migrations turned out to be missing from the production
-- database one at a time, each found only when something broke weeks
-- or months later, and each time the symptom pointed somewhere else:
--
--   0067  the catalogue import, reported as "could not find the table
--         public.product_categories in the schema cache", which reads
--         like a caching problem and is not.
--   0071  the nexus report, silently empty.
--   0023  the Art Collective wizard, reported as "the database has the
--         new form's columns but its API hasn't picked them up yet",
--         about a column added in 2024.
--
-- PostgREST's schema-cache errors cannot distinguish a cache that is
-- behind from an object that is not there (see lib/schemaCache.ts), so
-- the error never says which, and every one of those three cost
-- several rounds of guessing. This query answers it outright.
--
-- Generated from the migration files: every `create table`, every
-- `alter table ... add column`, and every `create function` in
-- supabase/migrations. Regenerate it after adding migrations.
--
-- Columns are only checked on tables that exist, so one missing table
-- reports once rather than once per column.
--
-- Verified against a Postgres 16 with all 70 migrations applied: zero
-- rows. Then with art_products.size_stock, square_orders.ship_state
-- and shop_settings removed: exactly those three rows, each naming its
-- own migration.

with want_tables(t, mig) as (values
  ('abandoned_checkouts','0043_abandoned_checkouts.sql'),
  ('account_media','0021_account_media.sql'),
  ('ambassador_payouts','0033_ba_admin.sql'),
  ('ambassadors','0001_init.sql'),
  ('approval_tokens','0018_approval_tokens.sql'),
  ('art_consignment_requests','0063_art_product_wizard.sql'),
  ('art_products','0019_art_collective.sql'),
  ('art_profiles','0019_art_collective.sql'),
  ('blog_posts','0046_blog.sql'),
  ('channel_listings','0053_channel_sync.sql'),
  ('channel_orders','0054_channel_orders.sql'),
  ('contact_messages','0009_contact_messages.sql'),
  ('custom_design_submissions','0008_custom_design.sql'),
  ('custom_events','0047_custom_events.sql'),
  ('event_rsvps','0010_event_rsvps.sql'),
  ('event_sales_applications','0016_event_sales.sql'),
  ('event_sales_signups','0016_event_sales.sql'),
  ('game_prize_claims','0030_game_prize_claims.sql'),
  ('links','0002_auth_and_links.sql'),
  ('musician_profiles','0017_musician_profiles.sql'),
  ('newsletter_subscribers','0037_newsletter.sql'),
  ('oasis_catalogue_items','0027_oasis_catalogue.sql'),
  ('oasis_preorder_items','0027_oasis_catalogue.sql'),
  ('oasis_preorders','0027_oasis_catalogue.sql'),
  ('orders','0001_init.sql'),
  ('page_views','0031_analytics.sql'),
  ('product_categories','0067_own_catalogue.sql'),
  ('product_category_links','0067_own_catalogue.sql'),
  ('product_qr_codes','0065_product_qr_codes.sql'),
  ('product_reviews','0038_product_reviews.sql'),
  ('product_variations','0067_own_catalogue.sql'),
  ('products','0067_own_catalogue.sql'),
  ('review_requests','0042_review_requests.sql'),
  ('rolodex_contacts','0025_rolodex.sql'),
  ('scavenger_stamps','0029_scavenger_stamps.sql'),
  ('sessions','0002_auth_and_links.sql'),
  ('shop_settings','0069_shop_settings.sql'),
  ('square_inventory_counts','0003_square_sync.sql'),
  ('square_order_line_items','0003_square_sync.sql'),
  ('square_orders','0003_square_sync.sql'),
  ('square_product_variations','0003_square_sync.sql'),
  ('square_products','0003_square_sync.sql'),
  ('stock','0052_inventory.sql'),
  ('stock_movements','0052_inventory.sql'),
  ('stock_sync_queue','0053_channel_sync.sql'),
  ('store_promos','0059_store_promos.sql'),
  ('utm_links','0034_utm_links.sql'),
  ('water_prize_claims','0028_water_prize_claims.sql'),
  ('whoa_card_claims','0058_wallet.sql'),
  ('whoa_map_pins','0056_whoa_map.sql'),
  ('whoa_wallet_transactions','0058_wallet.sql'),
  ('whoa_wallets','0058_wallet.sql')
), want_cols(t, c, mig) as (values
  ('ambassadors','deleted_at','0014_account_soft_delete.sql'),
  ('ambassadors','is_super_admin','0005_account_permissions.sql'),
  ('ambassadors','password_hash','0002_auth_and_links.sql'),
  ('ambassadors','perm_ambassador','0005_account_permissions.sql'),
  ('ambassadors','perm_analytics','0031_analytics.sql'),
  ('ambassadors','perm_art','0019_art_collective.sql'),
  ('ambassadors','perm_art_admin','0019_art_collective.sql'),
  ('ambassadors','perm_ba_admin','0033_ba_admin.sql'),
  ('ambassadors','perm_blog','0046_blog.sql'),
  ('ambassadors','perm_customer_admin','0036_customer_admin.sql'),
  ('ambassadors','perm_event_sales','0016_event_sales.sql'),
  ('ambassadors','perm_events_admin','0011_events_admin_permission.sql'),
  ('ambassadors','perm_music','0005_account_permissions.sql'),
  ('ambassadors','perm_music_admin','0048_music_admin.sql'),
  ('ambassadors','perm_newsletter','0037_newsletter.sql'),
  ('ambassadors','perm_reviews','0038_product_reviews.sql'),
  ('ambassadors','perm_rolodex','0025_rolodex.sql'),
  ('ambassadors','perm_rsvp_admin','0024_rsvp_checkin.sql'),
  ('ambassadors','perm_ssbd','0005_account_permissions.sql'),
  ('ambassadors','perm_vendor','0005_account_permissions.sql'),
  ('ambassadors','square_customer_id','0006_square_customer_id.sql'),
  ('ambassadors','vendor_slug','0004_vendor_slug.sql'),
  ('art_products','care','0063_art_product_wizard.sql'),
  ('art_products','fragile','0063_art_product_wizard.sql'),
  ('art_products','materials','0063_art_product_wizard.sql'),
  ('art_products','one_of_one','0063_art_product_wizard.sql'),
  ('art_products','package_cm','0063_art_product_wizard.sql'),
  ('art_products','pending_action','0022_art_product_change_requests.sql'),
  ('art_products','pending_changes','0022_art_product_change_requests.sql'),
  ('art_products','pending_note','0022_art_product_change_requests.sql'),
  ('art_products','pending_requested_at','0022_art_product_change_requests.sql'),
  ('art_products','processing_days','0063_art_product_wizard.sql'),
  ('art_products','product_type','0063_art_product_wizard.sql'),
  ('art_products','promos_opt_in','0063_art_product_wizard.sql'),
  ('art_products','retail_note','0064_art_retail_intake.sql'),
  ('art_products','retail_received_at','0064_art_retail_intake.sql'),
  ('art_products','retail_received_by','0064_art_retail_intake.sql'),
  ('art_products','retail_shelved_at','0064_art_retail_intake.sql'),
  ('art_products','retail_state','0064_art_retail_intake.sql'),
  ('art_products','retail_tagged_at','0064_art_retail_intake.sql'),
  ('art_products','retail_units_received','0064_art_retail_intake.sql'),
  ('art_products','sells_online','0063_art_product_wizard.sql'),
  ('art_products','sells_retail','0063_art_product_wizard.sql'),
  ('art_products','shelf_location','0064_art_retail_intake.sql'),
  ('art_products','size_stock','0023_art_product_size_stock.sql'),
  ('art_products','sku_seq','0063_art_product_wizard.sql'),
  ('art_products','story','0063_art_product_wizard.sql'),
  ('art_products','type_fields','0063_art_product_wizard.sql'),
  ('art_products','updated_at','0072_art_product_drafts.sql'),
  ('art_products','variants','0063_art_product_wizard.sql'),
  ('art_products','weight_grams','0063_art_product_wizard.sql'),
  ('event_rsvps','checked_in_at','0024_rsvp_checkin.sql'),
  ('event_rsvps','checked_in_by','0024_rsvp_checkin.sql'),
  ('event_rsvps','quantity','0026_rsvp_quantity.sql'),
  ('event_rsvps','selected_artist','0012_event_rsvp_artist.sql'),
  ('event_rsvps','waiver_agreed_at','0013_event_rsvp_waiver.sql'),
  ('links','is_custom_code','0051_ambassador_custom_codes.sql'),
  ('musician_profiles','review_note','0048_music_admin.sql'),
  ('musician_profiles','reviewed_at','0048_music_admin.sql'),
  ('musician_profiles','reviewed_by','0048_music_admin.sql'),
  ('musician_profiles','site_hidden','0050_music_site_visibility.sql'),
  ('musician_profiles','site_hidden_at','0050_music_site_visibility.sql'),
  ('musician_profiles','site_hidden_by','0050_music_site_visibility.sql'),
  ('musician_profiles','slug','0049_music_public_slug.sql'),
  ('musician_profiles','status','0048_music_admin.sql'),
  ('newsletter_subscribers','imported_from','0040_email_text.sql'),
  ('newsletter_subscribers','optin_recorded','0040_email_text.sql'),
  ('newsletter_subscribers','phone','0040_email_text.sql'),
  ('newsletter_subscribers','phone_e164','0040_email_text.sql'),
  ('newsletter_subscribers','prefs_updated_at','0045_campaign_preferences.sql'),
  ('newsletter_subscribers','sms_consent','0040_email_text.sql'),
  ('newsletter_subscribers','sms_consent_at','0040_email_text.sql'),
  ('newsletter_subscribers','sms_consent_source','0040_email_text.sql'),
  ('newsletter_subscribers','square_customer_id','0040_email_text.sql'),
  ('newsletter_subscribers','status','0040_email_text.sql'),
  ('newsletter_subscribers','sub_drops_monthly','0045_campaign_preferences.sql'),
  ('newsletter_subscribers','sub_events_weekly','0045_campaign_preferences.sql'),
  ('newsletter_subscribers','sub_newsletter_monthly','0045_campaign_preferences.sql'),
  ('newsletter_subscribers','tags','0040_email_text.sql'),
  ('newsletter_subscribers','unsub_reason','0040_email_text.sql'),
  ('newsletter_subscribers','unsubscribed_at','0040_email_text.sql'),
  ('newsletter_subscribers','updated_at','0040_email_text.sql'),
  ('page_views','channel','0032_traffic_channels.sql'),
  ('page_views','is_entry','0032_traffic_channels.sql'),
  ('page_views','utm_campaign','0032_traffic_channels.sql'),
  ('page_views','utm_content','0035_utm_content.sql'),
  ('page_views','utm_medium','0032_traffic_channels.sql'),
  ('page_views','utm_source','0032_traffic_channels.sql'),
  ('page_views','utm_term','0035_utm_content.sql'),
  ('product_variations','square_variation_id','0070_square_variation_link.sql'),
  ('square_orders','channel','0044_order_channel.sql'),
  ('square_orders','fulfillment_type','0044_order_channel.sql'),
  ('square_orders','ship_country','0071_order_destination.sql'),
  ('square_orders','ship_state','0071_order_destination.sql'),
  ('square_product_variations','sku','0055_variation_sku.sql'),
  ('stock_movements','square_order_id','0067_own_catalogue.sql'),
  ('store_promos','automatic','0062_automatic_store_promos.sql'),
  ('whoa_map_pins','located_by','0057_map_pin_coords.sql')
), want_funcs(f, mig) as (values
  ('adjust_stock','0052_inventory.sql'),
  ('adjust_wallet_balance','0058_wallet.sql'),
  ('apply_square_sale','0068_square_sale_decrement.sql'),
  ('claim_channel_order','0054_channel_orders.sql'),
  ('ensure_wallet','0058_wallet.sql'),
  ('increment_ambassador_clicks','0001_init.sql'),
  ('increment_link_clicks','0002_auth_and_links.sql'),
  ('queue_stock_sync','0053_channel_sync.sql'),
  ('record_store_promo_use','0059_store_promos.sql'),
  ('redeem_wallet_claim','0058_wallet.sql'),
  ('set_stock','0052_inventory.sql'),
  ('whoa_map_top_taggers','0060_whoa_map_stats.sql'),
  ('whoa_map_totals','0060_whoa_map_stats.sql')
)
select mig, 'table ' || t as missing from want_tables w
where not exists (select 1 from information_schema.tables
                  where table_schema='public' and table_name=w.t)
union all
select mig, 'column ' || t || '.' || c from want_cols w
where exists (select 1 from information_schema.tables
              where table_schema='public' and table_name=w.t)
  and not exists (select 1 from information_schema.columns
                  where table_schema='public' and table_name=w.t and column_name=w.c)
union all
select mig, 'function ' || f from want_funcs w
where not exists (select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                  where n.nspname='public' and p.proname=w.f)
order by 1, 2;
