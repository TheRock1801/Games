# Games

Personal game development projects.

## Tiny Rugby Simulator (TRS)

A mobile-first rugby union career game: club seasons and finals, a 24-nation international cup, set plays,
the open market. Source code is in [`tiny-rugby-simulator/`](tiny-rugby-simulator/). Android app ID
`tinyrugbysimulator.game`.

## Tiny League Simulator (TLS)

The same game turned into rugby league: six-tackle sets, play-the-ball, field goals, 40/20s, NRL and
Super League clubs and a 16-nation World Cup. Source code is in
[`tiny-league-simulator/`](tiny-league-simulator/). Android app ID `tinyleaguesimulator.game`.

Both titles are TINY in small blocky letters, the code in huge orange letters (RUGBY / LEAGUE), and
SIMULATOR in small blocky letters.

### Running locally

```bash
cd tiny-rugby-simulator   # or tiny-league-simulator
npm ci
npx vite --host           # rugby on port 5173, league on 5174
```

### Validation

```bash
npm test
npm run build
```

Getting each onto Google Play: see `STORE.md` in its folder. The work is done on Rocky's PC and copied here
with `bash tools/push-github.sh` from each project; the `pc` and `league-pc` branches hold each project's own
history.
