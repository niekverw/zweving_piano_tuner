# The copy of the backups in Backblaze B2.  Part of run.sh (`backup` and `fetch`); runs on the host, not in a
# container.  Only with $SECRETS/backup.env (mode 600), with these lines:
#   B2_BUCKET=...   B2_PREFIX=pianotuner   B2_APPLICATION_KEY_ID=...   B2_APPLICATION_KEY=...
#   B2_CLI=/path/to/b2        (only if `b2` is not on the PATH of cron)
# In the bucket, all under <prefix>/: db/<stamp>.dump and recordings/sessions/.  What disappears or changes here stays
# there for 90 days (b2 sync --keep-days).  A much smaller set never replaces or removes anything.

OFFSITE_CONFIG=$SECRETS/backup.env
KEEP_DAYS=90

# One setting; the file is read in a subshell, so the keys never enter this one.
setting() ( . "$OFFSITE_CONFIG"; printf '%s' "${!1:-}" )

# b2 with the keys in its environment only: not in arguments, not in the log.  B2_ACCOUNT_INFO names a file that is
# never made, so b2 keeps its login in memory and does not even read the cached account of another program.
b2_run() (
    cli="$(setting B2_CLI)"
    . "$OFFSITE_CONFIG"
    export B2_APPLICATION_KEY_ID B2_APPLICATION_KEY B2_ACCOUNT_INFO="$BACKUPS/.no-b2-account"
    exec "${cli:-b2}" "$@"
)

# Sets BUCKET and PREFIX, or stops.
offsite_settings() {
    [[ "$(stat -c %a "$OFFSITE_CONFIG")" == 600 ]] || { say "NOT UPLOADED: chmod 600 $OFFSITE_CONFIG"; exit 1; }
    BUCKET="$(setting B2_BUCKET)"
    PREFIX="$(setting B2_PREFIX)"
    PREFIX="${PREFIX#/}"; PREFIX="${PREFIX%/}"
    # the bucket may be shared, and syncing removes files: never in the folder of another program
    if [[ -z $BUCKET || $PREFIX != pianotuner* ]]; then
        say "NOT UPLOADED: $OFFSITE_CONFIG must set B2_BUCKET, and B2_PREFIX to pianotuner or a name that starts with it"
        exit 1
    fi
    local cli
    cli="$(setting B2_CLI)"
    command -v "${cli:-b2}" >/dev/null || { say "NOT UPLOADED: no b2 program (${cli:-b2})"; exit 1; }
}

failed() { say "UPLOAD TO BACKBLAZE FAILED ($1).  The local backup is there."; exit 1; }

# upload <newest local backup>
upload() {
    if [[ ! -e $OFFSITE_CONFIG ]]; then
        say "Local only: no $OFFSITE_CONFIG."
        return
    fi
    offsite_settings
    local set=$1 state="$BACKUPS/uploaded.counts" now before=() smaller="" i dumps d
    local recordings="b2://$BUCKET/$PREFIX/recordings/sessions" keep=()
    # --replace-newer: what is here counts, also when a restore made a file older than its copy in the bucket
    local how=(--no-progress --replace-newer)
    # pianos, takes, recording files
    read -r -a now < <(echo "$(database_tool psql -Atc "SELECT concat_ws(' ', (SELECT count(*) FROM pianotuner_sessions),
        (SELECT count(*) FROM pianotuner_recordings))") $(find "$set/recordings/sessions" -type f 2>/dev/null | wc -l)")
    [[ ${#now[@]} == 3 ]] || failed "could not count the data"
    [[ -f $state ]] && read -r -a before <"$state"
    for i in 0 1 2; do
        # empty, or over 25 % smaller than the last upload
        if ((now[i] == 0 || now[i] * 4 < ${before[i]:-0} * 3)); then smaller=yes; fi
    done

    if [[ -n $smaller ]]; then
        b2_run file upload --no-progress "$BUCKET" "$set/database.dump" "$PREFIX/db/suspect-$(basename "$set").dump" \
            >/dev/null || failed "database"
        if ((now[2] > 0)); then
            b2_run sync "${how[@]}" "$set/recordings/sessions" "$recordings" || failed "recordings"
        fi
        say "WARNING: MUCH LESS DATA THAN LAST TIME (pianos takes files: now ${now[*]}, last upload ${before[*]:-none})."
        say "Nothing in Backblaze was replaced or removed; the dump is there as suspect-...  If this is right:  rm $state"
        exit 1
    fi

    # without an earlier upload from here, only add: this may be a new computer with less than the bucket holds
    [[ -f $state ]] && keep=(--keep-days "$KEEP_DAYS")
    b2_run sync "${how[@]}" "${keep[@]}" "$set/recordings/sessions" "$recordings" || failed "recordings"
    # after the recordings: `fetch` takes the recordings that were uploaded before a dump
    dumps="$(mktemp -d "$BACKUPS/.dumps-XXXXXX")"
    for d in "$BACKUPS"/20*; do ln "$d/database.dump" "$dumps/$(basename "$d").dump"; done
    b2_run sync "${how[@]}" "${keep[@]}" "$dumps" "b2://$BUCKET/$PREFIX/db" || { rm -rf -- "$dumps"; failed "database"; }
    rm -rf -- "$dumps"
    echo "${now[*]}" >"$state"
    say "Uploaded to b2://$BUCKET/$PREFIX/"
}

# fetch <new folder> [YYYY-MM-DD]: the newest set, or the last one up to that day, ready for `restore`
fetch() {
    local into=${1:?fetch needs a folder for the download} day=${2:-9999-99-99} listing plan id name
    [[ -e $OFFSITE_CONFIG ]] || { say "No $OFFSITE_CONFIG."; exit 1; }
    [[ $day =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { say "The date is YYYY-MM-DD."; exit 1; }
    if [[ -n "$(ls -A "$into" 2>/dev/null)" ]]; then say "$into is not empty."; exit 1; fi
    offsite_settings
    umask 077
    mkdir -p "$into/recordings/sessions"
    listing="$into/.listing.json"
    plan="$into/.plan"
    b2_run ls --json --versions --recursive "b2://$BUCKET/$PREFIX/" >"$listing" || { say "Backblaze could not be listed."; exit 1; }
    # What a download of today's files would get wrong: "id<tab>path" to fetch, "-<tab>path" to take away again
    python3 -I - "$listing" "$PREFIX" "$day" >"$plan" <<'PY' || { say "No backup up to that day in Backblaze."; exit 1; }
import json, re, sys
listing, prefix, day = sys.argv[1:]
versions = sorted(json.load(open(listing)), key=lambda v: v["uploadTimestamp"])
uploads = [v for v in versions if v["action"] == "upload"]
dumps = {m[1]: v for v in uploads if (m := re.fullmatch(re.escape(prefix) + r"/db/(\d{4}-\d\d-\d\d-\d{6})\.dump", v["fileName"]))}
stamps = sorted(s for s in dumps if s[:10] <= day)
if not stamps:
    sys.exit(1)
dump = dumps[stamps[-1]]
print(dump["fileId"], "database.dump", sep="\t")
under = prefix + "/recordings/"
def latest(upto):       # per name the last upload or removal ("hide"): what was, or is, there
    return {v["fileName"]: v for v in versions if v["fileName"].startswith(under) and ".." not in v["fileName"]
            and v["action"] in ("upload", "hide") and v["uploadTimestamp"] <= upto}
then, today = latest(dump["uploadTimestamp"]), latest(float("inf"))
for name, now in today.items():
    v = then.get(name)
    want = v["fileId"] if v and v["action"] == "upload" else None
    have = now["fileId"] if now["action"] == "upload" else None
    if want != have:
        print(want or "-", "recordings/" + name[len(under):], sep="\t")
print("Set of", stamps[-1], file=sys.stderr)
PY
    b2_run sync --no-progress "b2://$BUCKET/$PREFIX/recordings/sessions" "$into/recordings/sessions" >/dev/null || { say "The download failed."; exit 1; }
    while IFS=$'\t' read -r id name; do
        if [[ $id == - ]]; then rm -f -- "$into/$name"; continue; fi
        mkdir -p "$into/$(dirname "$name")"
        b2_run file download --no-progress "b2id://$id" "$into/$name" >/dev/null || { say "The download failed."; exit 1; }
    done <"$plan"
    rm -f -- "$listing" "$plan"
    say "Fetched into $into.  To put it back:  ./run.sh stop && ./run.sh restore $into --replace"
}
