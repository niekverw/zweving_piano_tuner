#!/usr/bin/env bash
# The piano tuner in Docker (compose.yaml).  It never kills a process.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

usage() {
    cat <<'USAGE'
Usage: ./run.sh [command]

  start            (default) build the images and start the app on http://localhost:5180
                   (port 5183 is the same app for a Cloudflare tunnel, if there is one).
                   Run it again after a code change.
  stop             stop the app
  logs [service]   follow the logs (backend, web, db)
  backup           database and recordings to ~/pianotuner-backups (PIANO_BACKUPS); the newest 7 are kept.
                   With secrets/backup.env also to Backblaze B2 (offsite.sh)
  fetch <dir> [day]  from Backblaze into a new folder: the newest set, or the last one up to YYYY-MM-DD
  restore <dir>    put a backup back (app stopped).  With data already there: restore <dir> --replace
  add-user <name>  make an account; asks for the password, or reads it from standard input
  reset-password <name>   a new password, shown once; signs that account out everywhere
  give-pianos <name>      every piano that has no user yet becomes that account's
  test [args]      backend tests in a container without network, secrets or recordings (args go to pytest;
                   they run on all cores, -n 0 runs them one by one)
USAGE
}

say() { echo "[pianotuner] $*"; }

# The same string engine.settings.engine_version() makes from git (the image has no git).
ENGINE_VERSION="$(git -C backend/engine rev-parse --short HEAD 2>/dev/null || true)"
if [[ -n $ENGINE_VERSION && -n "$(git -C backend/engine status --porcelain -- . 2>/dev/null)" ]]; then
    ENGINE_VERSION+="+dirty"
fi
export ENGINE_VERSION

# The Node version of the frontend image: the one place it is written.
NODE_VERSION="$(<.nvmrc)"
export NODE_VERSION

SECRETS=${PIANO_SECRETS:-./secrets}
STORAGE=${PIANO_STORAGE:-./backend/storage}
BACKUPS=${PIANO_BACKUPS:-$HOME/pianotuner-backups}

new_secret() { openssl rand -base64 33 | tr '+/' '-_'; }

# The folder is closed to other users; the file is readable so that the containers' users can read it.
make_secrets() {
    mkdir -p "$SECRETS"
    chmod 700 "$SECRETS"
    if [[ ! -s $SECRETS/db_password ]]; then
        new_secret >"$SECRETS/db_password"
        mkdir -p "$STORAGE"         # a new installation.  Later a missing folder is an error: compose.yaml never makes it
    fi
    chmod 644 "$SECRETS/db_password"
}

# Read-only (backend/app/schema_check.py).  The app never alters the database: that is done by hand.
check_database() {
    local said
    if ! said="$(docker compose run --rm --no-deps -T backend python -m app.schema_check </dev/null)"; then
        say "The database check failed (see above).  Nothing was replaced: a running app keeps running."
        exit 1
    fi
    echo "$said"
    # an empty database numbers its pianos from 1 again and would record over the files of the pianos in storage
    if [[ $said == "New database"* && -n "$(ls -A "$STORAGE/sessions" 2>/dev/null)" ]]; then
        say "The database is empty but $STORAGE holds recordings.  Put the database back first:  ./run.sh restore <backup folder> --replace"
        exit 1
    fi
}

start() {
    make_secrets
    say "Building images (engine version: ${ENGINE_VERSION:-no git})..."
    docker compose build backend web
    say "Checking the database..."
    docker compose up -d --wait db
    check_database
    say "Starting..."
    if ! docker compose up -d --wait --wait-timeout 180; then
        say "Start failed.  See:  ./run.sh logs"
        exit 1
    fi
    say "Running:  http://localhost:${PIANO_PORT:-5180}"
    say "Logs: ./run.sh logs    Stop: ./run.sh stop"
}

database_tool() { docker compose exec -T db "$@" -U pianotuner -d pianotuner; }

account() { docker compose exec -T backend python -m app.accounts "$@"; }

add_user() {
    local name=${1:?add-user needs a username} password
    # never an argument of a program, so never in the list of processes
    if [[ -t 0 ]]; then
        read -rsp "Password for $name: " password
        echo
        printf '%s\n' "$password" | account add-user "$name"
    else
        account add-user "$name"
    fi
}

backup() {
    local stamp latest new
    stamp="$(date +%Y-%m-%d-%H%M%S)"
    umask 077
    mkdir -p "$BACKUPS"
    BACKUPS="$(realpath "$BACKUPS")"
    latest="$(find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | tail -n 1)"
    new="$BACKUPS/.partial-$stamp"
    mkdir "$new"
    # unchanged recordings are hard links to the previous backup, so seven backups take little more than one
    local copy=(rsync -a ${latest:+--link-dest="$latest/recordings"} "$STORAGE/" "$new/recordings/")
    # before and after the dump: a note recorded again in between removes the file the dump names
    "${copy[@]}"
    database_tool pg_dump -Fc >"$new/database.dump"
    "${copy[@]}"
    mv "$new" "$BACKUPS/$stamp"
    find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d -name '20*' | sort | head -n -7 | xargs -r rm -rf --
    say "Backup: $BACKUPS/$stamp ($(du -sh "$BACKUPS/$stamp" | cut -f1))"
    upload "$BACKUPS/$stamp"
}

restore() {
    local from=${1:?restore needs a backup folder} replace=${2:-} rows aside
    [[ -f $from/database.dump && -d $from/recordings ]] || { say "$from is not a backup"; exit 1; }
    if [[ -n "$(docker compose ps -q --status running backend)" ]]; then
        say "Stop the app first:  ./run.sh stop"
        exit 1
    fi
    make_secrets
    mkdir -p "$STORAGE"
    docker compose up -d --wait db
    rows="$(database_tool psql -Atc "SELECT CASE WHEN to_regclass('pianotuner_sessions') IS NULL THEN 0 ELSE
        (xpath('/row/n/text()', query_to_xml('SELECT count(*) AS n FROM pianotuner_sessions', false, true, '')))[1]::text::int END")"
    if [[ $replace != --replace && ($rows != 0 || -n "$(ls -A "$STORAGE/sessions" 2>/dev/null)") ]]; then
        say "There is data already ($rows pianos).  Nothing was changed.  To replace it:  ./run.sh restore $from --replace"
        exit 1
    fi
    database_tool pg_restore --clean --if-exists --no-owner --single-transaction --exit-on-error <"$from/database.dump"
    if [[ -e $STORAGE/sessions ]]; then
        aside="$STORAGE/sessions.before-restore-$(date +%Y%m%d-%H%M%S)"
        mv "$STORAGE/sessions" "$aside"
        say "The recordings that were there are in $aside"
    fi
    cp -a "$from/recordings/." "$STORAGE/"
    say "Restored $from.  Start with:  ./run.sh"
}

source ./offsite.sh

command="${1:-start}"
[[ $# -gt 0 ]] && shift
case $command in
    start)   start ;;
    stop)    docker compose stop ;;
    logs)    docker compose logs --follow --tail=200 "$@" ;;
    backup)  backup ;;
    restore) restore "$@" ;;
    fetch)   fetch "$@" ;;
    add-user) add_user "$@" ;;
    reset-password|give-pianos) account "$command" "$@" </dev/null ;;
    test)
        docker compose build backend
        docker compose run --rm tools python -m pytest -p no:cacheprovider -n auto --dist loadgroup "$@"
        ;;
    -h|--help|help) usage ;;
    *) usage >&2; exit 2 ;;
esac
