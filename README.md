# The Drop: Holiday Edition

A Christmas party game for 2 to 20 players. One laptop or TV shows a 3D peg board in a snowy night scene. Everyone else plays from their phone.

- **Host screen:** `index.html`
- **Phones ("The Workshop"):** `play.html` (players scan the QR code on the host screen)

No build step, no server, no paid services. Plain HTML, CSS and JavaScript modules.

## Also in this repo: Reindeer Races

A New Year's Eve race for 1 to 20 players, in `reindeer/`. Open `https://<your-user>.github.io/<repo>/reindeer/` on the laptop. It uses the same Firebase project, rules, and `config.js`, so there's nothing extra to set up.

- **Tap to run.** Steady, quick tapping (about 7 taps a second) is best. Tap too wildly and the heat bar fills and your reindeer stumbles.
- **5 races count down from 11:55 PM,** then the Midnight Final is worth double points.
- Test it in one browser with `reindeer/?local=1&bots=5`. Race length, points, and tap balance live in `reindeer/run.js`.

## How a game runs

1. Players scan the QR code, type a name, snap a photo, and pick 1 of 16 Christmas themes.
2. The host presses **Start**. A storybook explains the rules.
3. Each round, everyone has **20 seconds** to pick a landing slot (tap another slot to change it). No pick means 0 points.
4. **Rounds 1 to 6, The Dropper:** one player gets 10 seconds to tap DROP and stop Santa's sliding arm.
5. **Rounds 7 to 12, The House:** a twist screen appears at halftime. One player slides Santa's hand anywhere from their phone, and it releases on its own when the 10 seconds run out.
6. Scoring by distance from the landing slot: **5, 4, 3, 2, 1**. Players who share a slot all score.
7. The board grows from 7 slots and 6 rows to 15 slots and 22 rows, so drops take longer each round (about 4 seconds in round 1, about 12 in the final round).
8. The leaderboard, called **The House**, appears at halftime and at the end. Phones show only your own rank, your +/- movement, and the players right above and below you.

Press **Esc** on the host for the menu: pause, sound, reset, drop a player, let new players join, end the game.

## Setup (about 15 minutes, $0)

### 1. Firebase (lets phones talk to the host screen)

1. Go to <https://console.firebase.google.com>, create a project (Analytics off is fine).
2. **Build > Realtime Database > Create database.** Pick any region, start in **locked mode**.
3. Open the database's **Rules** tab, paste the contents of `database.rules.json`, and **Publish**.
4. **Build > Authentication > Get started > Sign-in method > Anonymous > Enable.**
5. **Project settings (gear icon) > Your apps > Web (`</>`)**, register an app, and copy the `firebaseConfig` values into `config.js`. Make sure `databaseURL` is included.

Until step 5 is done the host runs in demo mode with elf bots, so you can check the board first.

### 2. GitHub Pages

1. Create a repository and upload every file in this folder (keep the folder structure, including `.nojekyll`).
2. **Settings > Pages > Deploy from a branch > main / (root).**
3. Open `https://<your-user>.github.io/<repo>/` on the laptop. Phones join from the QR code.

GitHub Pages on a **private** repo needs a paid GitHub plan. On the free plan the repo has to be public. Nothing in this repo is secret (see below), so public is safe.

## Security and privacy

- **No secrets live in this repo.** The Firebase web config is an identifier, not a password. Google documents it as safe to ship in client code. Access is controlled by the database rules.
- **Database rules (`database.rules.json`)** enforce: sign-in required, players can write only their own profile and picks (and only while joining or picking is open), only the current Dropper or House can control Santa's arm, only the room's host can write scores and game state, nobody can list rooms, and names, photos and picks are size and type checked.
- **Recommended extra lock:** in Google Cloud Console > APIs & Services > Credentials, edit the browser key and restrict it to the HTTP referrer `https://<your-user>.github.io/*`. Also add your GitHub Pages domain under Firebase Authentication > Settings > Authorized domains.
- **Photos** are shrunk to 160 px on the phone, stored only in the game room, and erased when the host picks "End game & erase photos". The host laptop also erases its older rooms the next time it opens the page.
- Room codes are 4 letters. Anyone at the party with the code can join while joining is open, and joining closes when the game starts.
- Player names are always rendered as text, never as HTML.
- Library versions are pinned (three.js 0.160.0, Firebase 10.12.2, qrcode-generator 1.4.4).

## Settings

Everything adjustable is in `config.js`: number of rounds, pick and stop timers, demo bot count, and optional custom audio clips.

Sound effects are synthesized in the browser, so there are no audio files to license.

**Voices:** drop MP3s into `audio/` using the file names in `audio/VOICE-SCRIPT.md` and they play automatically. Any missing file falls back to the browser's speech engine, which picks the most natural voice on the device (Microsoft Edge on a computer usually has the best ones). Applause clips are listed in `customAudio` in `config.js`. If your clips come from a free text-to-speech plan, check whether it asks for credit.

## Testing without Firebase

Open the host with `?local=1` and the phone page in another tab of the same browser:

```
index.html?local=1&bots=5
play.html?local=1&room=CODE
```

Add `&as=2` to a phone link to test a second player in the same browser. `?no3d=1` on the host skips the 3D board.

`?bots=N` adds bot players in any mode. The host tab has to stay visible, since browsers pause animation in hidden tabs.

## Files

```
index.html            host screen
play.html             phone controller (The Workshop)
config.js             Firebase config + game settings
database.rules.json   paste into Firebase Realtime Database rules
js/host.js            game flow, scoring, menu
js/board.js           3D scene (three.js)
js/physics.js         board layout + ball physics
js/audio.js           synthesized sound + voices
js/net.js             Firebase / local test transport
js/themes.js          16 profile themes + avatar drawing
js/play.js            phone logic
```
