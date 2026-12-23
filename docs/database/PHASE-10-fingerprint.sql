\pset pager off
DO $$
DECLARE r record; c bigint; h text;
BEGIN
  FOR r IN SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*), coalesce(md5(string_agg(md5(t::text), '''' ORDER BY md5(t::text))), ''-'') FROM %I t', r.table_name) INTO c, h;
    RAISE NOTICE '% | % | %', rpad(r.table_name, 36), lpad(c::text, 6), h;
  END LOOP;
END $$;
SELECT 'order28' AS k, md5(o::text) FROM orders o WHERE order_number = 28;
SELECT 'order28_items', count(*), md5(string_agg(md5(i::text), '' ORDER BY i.id::text)) FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.order_number = 28;
SELECT 'order28_history', count(*), md5(string_agg(md5(h::text), '' ORDER BY h.id::text)) FROM order_status_history h JOIN orders o ON o.id = h.order_id WHERE o.order_number = 28;
SELECT 'order28_payments', count(*), md5(string_agg(md5(p::text), '' ORDER BY p.id::text)) FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.order_number = 28;
SELECT 'order28_transactions', count(*), md5(string_agg(md5(t::text), '' ORDER BY t.id::text)) FROM payment_transactions t JOIN payments p ON p.id = t.payment_id JOIN orders o ON o.id = p.order_id WHERE o.order_number = 28;
SELECT 'order28_refunds', count(*), md5(string_agg(md5(r::text), '' ORDER BY r.id::text)) FROM refunds r JOIN payments p ON p.id = r.payment_id JOIN orders o ON o.id = p.order_id WHERE o.order_number = 28;
SELECT 'order28_webhooks', count(*), md5(string_agg(md5(w::text), '' ORDER BY w.id::text)) FROM payment_webhook_events w JOIN payments p ON p.id = w.payment_id JOIN orders o ON o.id = p.order_id WHERE o.order_number = 28;
SELECT 'switches', accepting_orders, online_payment_enabled, pay_at_pickup_enabled, cod_enabled, delivery_enabled, table_booking_enabled, self_pickup_enabled, drive_in_enabled FROM restaurant_settings;
SELECT 'hours', service, day_of_week, opens_at, closes_at, closes_next_day FROM business_hours ORDER BY 2,3,4;
SELECT 'halls', name, active, min_guests, max_guests FROM party_halls;
SELECT 'dbs', datname FROM pg_database WHERE NOT datistemplate ORDER BY 2;
SELECT 'flyway', max(installed_rank), max(version) FROM flyway_schema_history;
