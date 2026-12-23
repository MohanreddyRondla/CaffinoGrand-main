-- Caffino Grand: baseline migration.
-- Only enables PostgreSQL extensions that later migrations rely on. Business tables
-- (users, menu, orders, bookings, ...) are added module by module from Phase 2 onwards.

-- Case-insensitive text, for email addresses and staff usernames.
CREATE EXTENSION IF NOT EXISTS citext;

-- GiST support for scalar types. Booking tables use it for EXCLUDE constraints such as
-- "the same table cannot have two overlapping active bookings", which stops double booking
-- at the database level even under concurrent requests.
CREATE EXTENSION IF NOT EXISTS btree_gist;
