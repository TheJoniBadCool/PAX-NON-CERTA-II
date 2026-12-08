-- Run once after private-messaging.sql, including on existing projects.
alter table public.pax_private_messages
    add column original_recipient_id uuid references auth.users(id);

create table public.pax_intercept_rounds (
    room_code text not null references public.pax_rooms(code) on delete cascade,
    game_id integer not null check (game_id > 0),
    round integer not null check (round > 0),
    primary key (room_code, game_id)
);
create table public.pax_interceptions (
    room_code text not null,
    game_id integer not null,
    interceptor_id uuid not null references auth.users(id),
    target_id uuid not null references auth.users(id),
    until_round integer not null,
    primary key (room_code, game_id, interceptor_id, target_id),
    foreign key (room_code, game_id) references public.pax_intercept_rounds(room_code, game_id) on delete cascade,
    check (interceptor_id <> target_id)
);
alter table public.pax_intercept_rounds enable row level security;
alter table public.pax_interceptions enable row level security;
revoke all on public.pax_intercept_rounds, public.pax_interceptions from anon, authenticated;

create function public.pax_activate_intercept(
    p_code text, p_game integer, p_round integer, p_interceptor uuid, p_target uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare host uuid; current_round integer;
begin
    select host_id into host from public.pax_rooms where code = p_code and host_id = auth.uid();
    if host is null or p_game is null or p_game < 1 or p_round is null or p_round < 1
        or p_interceptor is null or p_target is null or p_interceptor = p_target
        or (p_interceptor <> host and not exists (
            select 1 from public.pax_connections where room_code = p_code and guest_id = p_interceptor
        )) or (p_target <> host and not exists (
            select 1 from public.pax_connections where room_code = p_code and guest_id = p_target
        )) then
        raise exception 'Invalid interception';
    end if;
    insert into public.pax_intercept_rounds(room_code, game_id, round)
    values (p_code, p_game, p_round) on conflict do nothing;
    select round into current_round from public.pax_intercept_rounds
    where room_code = p_code and game_id = p_game for update;
    if current_round < p_round and not exists (
        select 1 from public.pax_interceptions
        where room_code = p_code and game_id = p_game and until_round >= current_round
    ) then
        update public.pax_intercept_rounds set round = p_round
        where room_code = p_code and game_id = p_game;
        current_round := p_round;
    end if;
    if current_round <> p_round then raise exception 'Interception round mismatch'; end if;
    insert into public.pax_interceptions(room_code, game_id, interceptor_id, target_id, until_round)
    values (p_code, p_game, p_interceptor, p_target, p_round + 2)
    on conflict (room_code, game_id, interceptor_id, target_id)
    do update set until_round = greatest(public.pax_interceptions.until_round, excluded.until_round);
end;
$$;

create function public.pax_advance_intercept_round(p_code text, p_game integer, p_round integer)
returns void language plpgsql security definer set search_path = '' as $$
declare current_round integer;
begin
    if not exists (select 1 from public.pax_rooms where code = p_code and host_id = auth.uid())
        or p_game is null or p_round is null then raise exception 'Invalid interception round'; end if;
    select round into current_round from public.pax_intercept_rounds
    where room_code = p_code and game_id = p_game for update;
    if current_round is null or p_round not in (current_round, current_round + 1) then
        raise exception 'Interception round mismatch';
    end if;
    update public.pax_intercept_rounds set round = p_round
    where room_code = p_code and game_id = p_game;
end;
$$;

create or replace function public.pax_send_private(p_code text, p_connection_id uuid, p_recipient uuid, p_game integer, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare room public.pax_rooms; current_round integer;
begin
    select * into room from public.pax_rooms where code = p_code;
    if auth.uid() is null or room.code is null or room.host_seen < now() - interval '45 seconds'
        or p_recipient is null or p_recipient = auth.uid() or p_game is null or p_game < 1
        or p_body is null or char_length(p_body) not between 1 and 1000 or btrim(p_body) = '' then
        raise exception 'Invalid private message';
    end if;
    if auth.uid() <> room.host_id and not exists (
        select 1 from public.pax_connections c where c.id = p_connection_id
            and c.room_code = p_code and c.guest_id = auth.uid() and not c.closed
            and c.guest_seen >= now() - interval '45 seconds'
    ) then raise exception 'Sender is not connected to this room'; end if;
    if p_recipient <> room.host_id and not exists (
        select 1 from public.pax_connections c where c.room_code = p_code
            and c.guest_id = p_recipient and not c.closed
            and c.guest_seen >= now() - interval '45 seconds'
    ) then raise exception 'Recipient is not connected to this room'; end if;
    select round into current_round from public.pax_intercept_rounds
    where room_code = p_code and game_id = p_game for update;
    insert into public.pax_private_messages(room_code, sender_id, recipient_id, game_id, body)
    values (p_code, auth.uid(), p_recipient, p_game, p_body);
    if current_round is not null then
        insert into public.pax_private_messages(
            room_code, sender_id, recipient_id, game_id, body, original_recipient_id
        )
        select distinct p_code, auth.uid(), i.interceptor_id, p_game, p_body, p_recipient
        from public.pax_interceptions i
        where i.room_code = p_code and i.game_id = p_game and i.until_round >= current_round
            and i.target_id in (auth.uid(), p_recipient)
            and i.interceptor_id not in (auth.uid(), p_recipient);
    end if;
end;
$$;

revoke execute on function public.pax_activate_intercept(text, integer, integer, uuid, uuid),
    public.pax_advance_intercept_round(text, integer, integer) from public, anon;
grant execute on function public.pax_activate_intercept(text, integer, integer, uuid, uuid),
    public.pax_advance_intercept_round(text, integer, integer) to authenticated;
