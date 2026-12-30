# Development

## Layout
- `backend/app`: FastAPI, database, background jobs.
- `backend/engine`: audio measurement and tuning methods. No web or database code.
- `backend/evaluation`: benchmark, calibration, golden fixtures, the numbers in the docs.
- `frontend/src`: React and TypeScript. `shared` holds logic that several pages use; a feature does not import another feature.
- `shared/golden`: engine output that the frontend's port of the pitch measurement is tested against.
- `docs`: [deviations.md](deviations.md), [calibration.md](calibration.md), [literature](literature/README.md), and the look of the app in [design/theme.md](design/theme.md).

## Running
`./run.sh` builds and starts four containers (`compose.yaml`): `door`, `web` (nginx), `backend` and `db`. Only `door` is reachable, on 127.0.0.1. There is no auto-reload: run `./run.sh` again after a change.

For work on the frontend, use the Node version in `.nvmrc`:

```
cd frontend
nvm install
npm ci
npm run dev
```

This serves on http://localhost:5182 and passes `/api` on to the app on port 5180, so it works on the data you have there.

To run a second copy beside the first, set `COMPOSE_PROJECT_NAME`, `PIANO_IMAGE`, `PIANO_PORT`, `PIANO_PUBLIC_PORT`, `PIANO_STORAGE`, `PIANO_SECRETS` and `PIANO_BACKUPS`.

## Tests
- Backend: `./run.sh test` (no network, no secrets, no recordings). It takes pytest arguments: `./run.sh test tests/test_golden.py`.
- Backend without Docker, with Python 3.12:

  ```
  cd backend
  python3.12 -m venv venv
  venv/bin/pip install -r requirements.lock -r requirements-dev.txt
  venv/bin/python -m pytest -n auto --dist loadgroup
  ```
- Frontend, in `frontend/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npm run test:e2e` (mocked API; run `npx playwright install chromium webkit` once).

Outside pytest and Docker, set `DATABASE_URL` and `STORAGE_PATH` to throwaway values before importing `app`, as `backend/tests/conftest.py` does.

## Rules of the domain
- `f0` is the model fundamental in `f_n = n f0 sqrt(1 + B n^2)`, not the first partial, which is higher. Cents are f0 against 12-tone equal temperament, A4 = 440; on screen they count from the pitch of A4 set for the piano.
- Unmeasured is `None`: never 0, never equal temperament, never a placeholder. An assumed value is never shown as measured.
- A doubtful note (status `suspect`) feeds no curve by default.

## Changing the engine
- Every tunable is in `engine/settings.py` with its source; those of our own curve are in `engine/zweving_curve.py`, which has to work on its own, and `settings.py` imports them. Raise `VERSION` there when its results change. To try a value, make a profile ([calibration.md](calibration.md)).
- Every departure from a paper goes in [deviations.md](deviations.md) with an ID. Methods from papers and programs stay faithful to their source; our own ideas go in our own methods.
- Don't tune to the synthetic pianos alone. Check real recordings too.
- A change to pitch measurement must also be ported to `frontend/src/audio/enginePitch`. After that, or after a settings change, run `venv/bin/python -m evaluation.golden` in `backend/`.
- Stored results are marked out of date by a settings change, not by a code change.
- After the pianos in the app were analyzed or their curves calculated again, run `venv/bin/python -m evaluation.doc_numbers` in `backend/`. It renews our own numbers in the docs and on the research pages, and prints the sentences to correct by hand.

## Adding a method
1. `engine/settings.py`: its settings and `METHOD_GROUPS`.
2. `engine/methods.py`: `FAMILY`.
3. `engine/method_catalogue.py`: its name and texts. The frontend takes them from `GET /api/methods`.
4. `app/worker.py`: a branch, if it is a new family.
5. `evaluation/run.py`: its computation in the benchmark.
6. `frontend/src/methods/index.ts`: how it is drawn (`METHOD_STYLES`).

## API and database
- `frontend/src/api/schema.ts` is generated from the running backend with `npm run gen:api`. Change the backend first, run `./run.sh`, then generate.
- `frontend/src/test/fixtures/*.json` are the answers of `/api/methods` and `/api/profiles`, for the frontend's tests. `venv/bin/python -m evaluation.golden` in `backend/` writes them; `tests/test_golden.py` fails when they're out of date.
- A route that writes needs a rule in `WRITES` in `app/access.py`; a test fails without one. Only the owner of a piano can save to it.
- The app refuses to start if the database lacks something the models have. There is no migration code: change the schema with a separate SQL script, after a `./run.sh backup`.
