-- Daily guest clean-up at 03:17 UTC. NOT run yet.
-- Run it only when:
--   1. the game version that calls touch_last_seen is live on the web for at least 7 days
--      (older builds never update last_seen_at, so their guests would look abandoned), and
--   2. `select * from private.preview_guest_cleanup();` shows only accounts that should go.
-- Calling cron.schedule again with the same name replaces the old schedule.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('cleanup-guests', '17 3 * * *', 'select private.cleanup_guests()');
