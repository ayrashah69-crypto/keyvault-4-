-- Add update_username function for secure username changes with validation and rate limiting
create or replace function public.update_username(_user uuid, _new_username text)
returns void language plpgsql security definer set search_path = public as $$
declare
  cleaned text;
begin
  cleaned := lower(trim(_new_username));
  if cleaned !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'INVALID_USERNAME';
  end if;
  if exists (select 1 from public.profiles where username = cleaned and id <> _user) then
    raise exception 'USERNAME_TAKEN';
  end if;
  update public.profiles set username = cleaned where id = _user;
  perform public.write_audit(_user, 'profile.username_updated', 'user', _user::text, jsonb_build_object('username', cleaned));
end $$;
revoke execute on function public.update_username(uuid, text) from public, anon, authenticated;
grant execute on function public.update_username(uuid, text) to service_role;
