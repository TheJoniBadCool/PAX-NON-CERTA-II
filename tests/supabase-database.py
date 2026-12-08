"""Run with: uv run --no-project --with embedded-postgres --with 'psycopg[binary]' python3 tests/supabase-database.py"""
from pathlib import Path
from tempfile import TemporaryDirectory

import embedded_postgres
import psycopg


HOST = "00000000-0000-0000-0000-000000000001"
GUEST = "00000000-0000-0000-0000-000000000002"
OTHER = "00000000-0000-0000-0000-000000000003"
FOURTH = "00000000-0000-0000-0000-000000000004"


def main():
    with TemporaryDirectory(prefix="pax-db-test-") as directory:
        server = embedded_postgres.get_server(Path(directory) / "data")
        try:
            with psycopg.connect(server.get_uri(), autocommit=True) as db:
                db.execute("""
                    create role anon;
                    create role authenticated;
                    create schema auth;
                    create table auth.users(id uuid primary key);
                    create function auth.uid() returns uuid language sql stable as $$
                      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
                    $$;
                    grant usage on schema auth to authenticated;
                    create publication supabase_realtime;
                """)
                for user in (HOST, GUEST, OTHER, FOURTH):
                    db.execute("insert into auth.users values (%s)", (user,))
                guests = [f"00000000-0000-0000-0000-{number:012d}" for number in range(10, 26)]
                for user in guests:
                    db.execute("insert into auth.users values (%s)", (user,))
                migration = Path("supabase/multiplayer.sql").read_text()
                db.execute(migration)
                db.execute(Path("supabase/private-messaging.sql").read_text())
                db.execute(Path("supabase/intercept-messenger.sql").read_text())
                db.execute("set role authenticated")

                def acting_as(user):
                    db.execute("select set_config('request.jwt.claim.sub', %s, false)", (user,))

                acting_as(HOST)
                db.execute("select public.pax_create_room('ABCDE')")
                assert db.execute("select public.pax_heartbeat('ABCDE', null)").fetchone()[0]
                db.execute(
                    "select public.pax_host_turn('ABCDE', 1, 1, %s::jsonb, true)", ("[]",)
                )
                acting_as(GUEST)
                connection = db.execute("select public.pax_connect('ABCDE')").fetchone()[0]
                assert db.execute("select public.pax_heartbeat('ABCDE', %s)", (connection,)).fetchone()[0]
                db.execute(
                    "select public.pax_send(%s, %s::jsonb)",
                    (connection, '{"type":"commit","gameId":1,"round":1,"plan":[{"pieceId":"secret"}]}'),
                )
                assert db.execute("select count(*) from public.pax_turns").fetchone()[0] == 1
                assert db.execute("select count(*) from public.pax_messages").fetchone()[0] == 0

                acting_as(OTHER)
                other_connection = db.execute("select public.pax_connect('ABCDE')").fetchone()[0]
                assert db.execute("select count(*) from public.pax_turns").fetchone()[0] == 0
                assert db.execute("select count(*) from public.pax_messages").fetchone()[0] == 0
                try:
                    db.execute("select public.pax_send(%s, '{}'::jsonb)", (connection,))
                    raise AssertionError("Another guest must not send through this connection")
                except psycopg.errors.RaiseException:
                    pass
                db.execute(
                    "select public.pax_send_private('ABCDE', %s, %s, 1, %s)",
                    (other_connection, GUEST, "guest-to-guest secret"),
                )
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                try:
                    db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, %s)",
                               (other_connection, GUEST, "x" * 1001))
                    raise AssertionError("Oversized private messages must be rejected")
                except psycopg.errors.RaiseException:
                    pass
                try:
                    db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'spoof')",
                               (connection, GUEST))
                    raise AssertionError("Another guest must not use a sender's connection")
                except psycopg.errors.RaiseException:
                    pass
                try:
                    db.execute(
                        "select public.pax_send(%s, %s::jsonb)",
                        (other_connection, '{"type":"commit","plan":[]}'),
                    )
                    raise AssertionError("A commitment must specify its game and round")
                except psycopg.errors.RaiseException:
                    pass
                try:
                    db.execute("select public.pax_host_turn('ABCDE', 1, 1, '[]'::jsonb, true)")
                    raise AssertionError("Only the host can submit the host turn")
                except psycopg.errors.RaiseException:
                    pass

                acting_as(HOST)
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                db.execute("select public.pax_ack_private_messages(array[1]::bigint[])")
                assert db.execute("select count(*) from public.pax_turns").fetchone()[0] == 2
                message_id, payload = db.execute("select id, payload from public.pax_messages").fetchone()
                assert payload["plan"][0]["pieceId"] == "secret"
                db.execute("select public.pax_ack_messages(%s::bigint[])", ([message_id],))
                assert db.execute("select count(*) from public.pax_messages").fetchone()[0] == 0
                db.execute("select public.pax_send(%s, %s::jsonb)", (connection, '{"type":"sync"}'))

                acting_as(GUEST)
                private_id, sender, body = db.execute(
                    "select id, sender_id, body from public.pax_private_messages"
                ).fetchone()
                assert str(sender) == OTHER and body == "guest-to-guest secret"
                db.execute("select public.pax_ack_private_messages(%s::bigint[])", ([private_id],))
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'hello host')",
                           (connection, HOST))
                assert db.execute("select payload from public.pax_messages").fetchone()[0]["type"] == "sync"
                db.execute(
                    "select public.pax_send(%s, %s::jsonb)",
                    (connection, '{"type":"unlock","gameId":1,"round":1}'),
                )
                locked, plan = db.execute("select locked, plan from public.pax_turns").fetchone()
                assert not locked and plan is None

                acting_as(HOST)
                assert db.execute("select body from public.pax_private_messages").fetchone()[0] == "hello host"
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                db.execute("select public.pax_send_private('ABCDE', null, %s, 1, 'hello guest')", (GUEST,))
                acting_as(GUEST)
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                try:
                    db.execute("select public.pax_activate_intercept('ABCDE', 1, 1, %s, %s)", (GUEST, OTHER))
                    raise AssertionError("Only the host can activate interceptions")
                except psycopg.errors.RaiseException:
                    pass
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                acting_as(HOST)
                db.execute("select public.pax_activate_intercept('ABCDE', 1, 1, %s, %s)", (HOST, OTHER))
                db.execute("select public.pax_activate_intercept('ABCDE', 1, 1, %s, %s)", (HOST, GUEST))
                acting_as(OTHER)
                db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'intercepted')",
                           (other_connection, GUEST))
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                acting_as(HOST)
                rows = db.execute("select sender_id, original_recipient_id, body from public.pax_private_messages").fetchall()
                assert len(rows) == 1 and str(rows[0][0]) == OTHER and str(rows[0][1]) == GUEST
                assert rows[0][2] == "intercepted", "Overlapping targets produce one copy"
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                acting_as(GUEST)
                rows = db.execute("select original_recipient_id, body from public.pax_private_messages").fetchall()
                assert rows == [(None, "intercepted")]
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                acting_as(HOST)
                for round_number in (2, 3):
                    db.execute("select public.pax_advance_intercept_round('ABCDE', 1, %s)", (round_number,))
                    acting_as(GUEST)
                    db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, %s)",
                               (connection, OTHER, f"round {round_number}"))
                    acting_as(HOST)
                    assert db.execute("select body from public.pax_private_messages").fetchone()[0] == f"round {round_number}"
                    db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                db.execute("select public.pax_advance_intercept_round('ABCDE', 1, 4)")
                db.execute("select public.pax_advance_intercept_round('ABCDE', 1, 4)")
                acting_as(GUEST)
                db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'expired')", (connection, OTHER))
                acting_as(HOST)
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                db.execute("select public.pax_activate_intercept('ABCDE', 1, 4, %s, %s)", (HOST, OTHER))
                db.execute("select public.pax_advance_intercept_round('ABCDE', 1, 5)")
                db.execute("select public.pax_activate_intercept('ABCDE', 1, 5, %s, %s)", (HOST, OTHER))
                for round_number in (6, 7):
                    db.execute("select public.pax_advance_intercept_round('ABCDE', 1, %s)", (round_number,))
                acting_as(GUEST)
                db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'refreshed')", (connection, OTHER))
                acting_as(HOST)
                assert db.execute("select body from public.pax_private_messages").fetchone()[0] == "refreshed"
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                db.execute("select public.pax_advance_intercept_round('ABCDE', 1, 8)")
                db.execute("select public.pax_activate_intercept('ABCDE', 1, 12, %s, %s)", (HOST, OTHER))
                acting_as(GUEST)
                db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'later activation')", (connection, OTHER))
                acting_as(HOST)
                assert db.execute("select body from public.pax_private_messages").fetchone()[0] == "later activation"
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                acting_as(FOURTH)
                fourth_connection = db.execute("select public.pax_connect('ABCDE')").fetchone()[0]
                acting_as(HOST)
                db.execute("select public.pax_activate_intercept('ABCDE', 1, 12, %s, %s)", (FOURTH, GUEST))
                acting_as(GUEST)
                db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'two spies')", (connection, OTHER))
                acting_as(HOST)
                assert db.execute("select body from public.pax_private_messages").fetchone()[0] == "two spies"
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                acting_as(FOURTH)
                assert db.execute("select body from public.pax_private_messages").fetchone()[0] == "two spies"
                db.execute("select public.pax_ack_private_messages(array(select id from public.pax_private_messages))")
                db.execute("select public.pax_send_private('ABCDE', %s, %s, 1, 'my conversation')",
                           (fourth_connection, GUEST))
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                try:
                    db.execute("select * from public.pax_interceptions")
                    raise AssertionError("Interception metadata must not be readable")
                except psycopg.errors.InsufficientPrivilege:
                    pass
                acting_as(HOST)
                db.execute("select public.pax_close_room('ABCDE')")
                assert db.execute("select count(*) from public.pax_turns").fetchone()[0] == 0
                assert db.execute("select count(*) from public.pax_messages").fetchone()[0] == 0
                assert db.execute("select count(*) from public.pax_private_messages").fetchone()[0] == 0
                for room in ("KKKKK", "MMMMM"):
                    if room == "MMMMM":
                        db.execute("reset role")
                        db.execute(Path("supabase/16-player-connections.sql").read_text())
                        db.execute("set role authenticated")
                    acting_as(HOST)
                    db.execute("select public.pax_create_room(%s)", (room,))
                    for user in guests[:15]:
                        acting_as(user)
                        db.execute("select public.pax_connect(%s)", (room,))
                    acting_as(guests[15])
                    try:
                        db.execute("select public.pax_connect(%s)", (room,))
                        raise AssertionError("A room must reject a sixteenth guest")
                    except psycopg.errors.RaiseException as error:
                        assert "Too many room connections" in str(error)
                    acting_as(HOST)
                    db.execute("select public.pax_close_room(%s)", (room,))
            print("Supabase database tests passed")
        finally:
            server.cleanup()


if __name__ == "__main__":
    main()
