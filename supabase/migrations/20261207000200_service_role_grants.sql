-- Newer Supabase projects do not grant table privileges to the API roles by default. The Edge Functions use the
-- service role for exactly these tables (everything else goes through security definer functions), so grant only that.
grant select, update on public.support_delivery to service_role;   -- support-submit: delivery state per recipient
grant select on public.support_tickets to service_role;            -- support-submit /retry: re-read the ticket
grant select on public.app_settings to service_role;               -- support-submit: rate-limit salt
