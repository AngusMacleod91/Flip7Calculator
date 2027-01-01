# Flip 7 scorer

A score keeper for the card game Flip 7, made to be used on a phone at the table.

Open `index.html` in a browser. There is nothing to install or build.

- `game.js`: the rules and scoring
- `app.js`: the screens and buttons
- `style.css`: how it looks
- `manifest.webmanifest`, `icons/`: name and icons used when it is installed as an app
- `sw.js`: lets it open with no signal
- `test/game.test.js`: rule tests, run with `node --test`

The game in progress is saved in the browser, so refreshing the page does not lose it.
