#!/bin/sh
# Starts PostgreSQL, then makes it match DB_NAME, DB_USER and DB_PASSWORD from .env (see docker-compose.yml):
#   - creates the user if it's missing, and sets its password (so a changed password takes effect);
#   - creates the database and its test database (DB_NAME_test) if they're missing, owned by that user.
# It runs every time the container starts. Docker Compose recreates the container whenever those values
# change, so editing .env and running `npm run db:up` is all it takes. Nothing is ever deleted: a new
# DB_NAME gives you a new, empty database, and the old one stays.
set -eu

fail() {
  echo "db-start: $*" >&2
  exit 1
}

# Lower-case names only, so they mean the same in a URL, in psql and in SQL (the server checks this too).
for setting in DB_NAME DB_USER; do
  eval "value=\${$setting:-}"
  [ "${#value}" -le 58 ] || fail "$setting exceeds 58 characters"
  case "$value" in
    "" | [0-9]* | *[!a-z0-9_]*) fail "$setting='$value' in .env: use lower-case letters, digits and _ (start with a letter or _)" ;;
  esac
done
[ "$DB_USER" != postgres ] || fail "DB_USER must not be postgres"
case "$DB_PASSWORD" in
  *[![:space:]]*) ;;
  *) fail "DB_PASSWORD in .env is blank" ;;
esac

# A fresh cluster requires a bootstrap password until we disable admin network login.
POSTGRES_PASSWORD=$(od -An -N32 -tx1 /dev/urandom | tr -d '[:space:]')
[ "${#POSTGRES_PASSWORD}" -eq 64 ] || fail "could not generate bootstrap password"
export POSTGRES_PASSWORD

# The health check passes only once this file exists, so `npm run db:up` waits for the setup below.
rm -f /tmp/db-ready

# The image's own entrypoint: on a new volume it initialises the cluster, then it runs the server.
docker-entrypoint.sh postgres &
pg_pid=$!
trap 'kill -TERM "$pg_pid" 2>/dev/null || true' TERM INT

# Wait for the real server. Asking over TCP skips the temporary server that first-time initialisation
# runs, which listens on the Unix socket only.
until pg_isready -q -h 127.0.0.1 -U postgres; do
  kill -0 "$pg_pid" 2>/dev/null || fail "PostgreSQL stopped while starting; see the messages above"
  sleep 1
done

# Inside the container, connections from 127.0.0.1 need no password (the image's default), so the admin
# account "postgres" is used only from here. Its network password is removed below: from your machine,
# only DB_USER can log in.
if ! psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d postgres <<'SQL'
\getenv db DB_NAME
\getenv user DB_USER
\getenv password DB_PASSWORD
SELECT :'db' || '_test' AS test_db \gset

ALTER ROLE postgres PASSWORD NULL;

SELECT format('CREATE ROLE %I LOGIN', :'user')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'user') \gexec
ALTER ROLE :"user" WITH LOGIN PASSWORD :'password';

SELECT format('CREATE DATABASE %I OWNER %I', name, :'user')
FROM unnest(ARRAY[:'db', :'test_db']) AS name
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = name) \gexec

-- A database kept from an earlier DB_USER: hand it, and what's in it, to the current user.
SELECT format('ALTER DATABASE %I OWNER TO %I', d.datname, :'user')
FROM pg_database d
WHERE d.datname IN (:'db', :'test_db') AND pg_get_userbyid(d.datdba) <> :'user' \gexec
SQL
then
  kill -TERM "$pg_pid" 2>/dev/null || true
  wait "$pg_pid" || true
  fail "couldn't set up the database user and databases; see the messages above"
fi

# Inside each database, objects (tables, the migrations schema) still owned by an earlier user move to
# the current one, so a changed DB_USER can keep using a database it now owns.
for database in "$DB_NAME" "${DB_NAME}_test"; do
  psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres -d "$database" <<'SQL' || fail "couldn't hand $database to $DB_USER"
\getenv user DB_USER
SELECT format('ALTER %s %I.%I OWNER TO %I',
              CASE c.relkind WHEN 'S' THEN 'SEQUENCE' WHEN 'v' THEN 'VIEW' ELSE 'TABLE' END,
              n.nspname, c.relname, :'user')
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('public', 'drizzle') AND c.relkind IN ('r', 'p', 'S', 'v')
  AND pg_get_userbyid(c.relowner) NOT IN (:'user', 'postgres')
  AND NOT EXISTS (SELECT 1 FROM pg_depend dep WHERE dep.objid = c.oid AND dep.deptype IN ('a', 'i'))
\gexec
SELECT format('ALTER SCHEMA %I OWNER TO %I', nspname, :'user')
FROM pg_namespace
WHERE nspname IN ('public', 'drizzle') AND pg_get_userbyid(nspowner) NOT IN (:'user', 'pg_database_owner')
\gexec
SQL
done

touch /tmp/db-ready
echo "db-start: ready. Database '$DB_NAME' (and '${DB_NAME}_test') for user '$DB_USER'."

# Stay in the foreground until PostgreSQL stops. `docker stop` sends TERM, which the trap passes on.
while kill -0 "$pg_pid" 2>/dev/null; do
  wait "$pg_pid" || true
done
