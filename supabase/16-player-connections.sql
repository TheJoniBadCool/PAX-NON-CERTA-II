-- Run in the SQL Editor for an existing PaxNonCerta Supabase project.
create or replace function public.pax_connect(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare room public.pax_rooms; connection_id uuid;
begin
    select * into room from public.pax_rooms where code = p_code for update;
    if auth.uid() is null or room.code is null or room.host_seen < now() - interval '45 seconds' then
        raise exception 'Room not found or host offline';
    end if;
    if room.host_id = auth.uid() then raise exception 'Host cannot join their own room'; end if;
    update public.pax_connections set closed = true
    where room_code = p_code and guest_id = auth.uid() and not closed;
    if (select count(*) from public.pax_connections
        where room_code = p_code and not closed and guest_seen >= now() - interval '45 seconds') >= 15 then
        raise exception 'Too many room connections';
    end if;
    insert into public.pax_connections(room_code, guest_id) values (p_code, auth.uid())
    returning id into connection_id;
    return connection_id;
end;
$$;
