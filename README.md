# RX-404: SIGNAL

**A 30-night radio mystery your subreddit solves together.** Each night at 00:00 UTC a dying transmitter goes on the air over the subreddit. Hunt its three fragments across a shortwave dial, decode them (a numbers voice, a morse lamp, words painted into the static), then add your bearing to a community map and triangulate where the transmitter is.

> **Declared port.** RX-404: SIGNAL is a port of my own game *RX-404 · Dead Frequencies* ([repo](https://github.com/AryanMashalkar/last-transmission), [live](https://aryanmashalkar.github.io/last-transmission/), built Nov 2026 for the haX.baby 404 Hackathon). The receiver, waterfall spectrogram, signal model, spectrum-writing and the drifting-station chase come from the original. New for Reddit: the daily transmission generator, four decode puzzles, decoy stations, the illustrated receiver and coastline map, the 30-night story, the shared triangulation map, server-checked scoring, streaks, flair and the daily post scheduler.

## How a night plays (about 2 minutes)
1. **Hunt.** Turn the dial or drag across the waterfall. The real station is faint and flickers; decoys (weather beacons, time signals) are steadier. Signal meter, sound and the waterfall all guide you.
2. **Decode.** Locking on opens a puzzle. The order rotates daily:
   - **Numbers:** a voice reads four digits (they also flash on screen when muted).
   - **Morse:** a lamp keys a word, with sound when it's on. A chart is one tap away.
   - **Spectrum:** the station writes words into the waterfall itself.
   - **Picture:** the station paints an image into the static, and you pick what you saw.
3. **Follow.** After each fragment the station slips to a new frequency.
4. **Triangulate.** Your run becomes a bearing line on tonight's map, tighter if you decoded cleanly and didn't use the scanner. Tap where the lines cross to log your fix. Early listeners have fewer lines to go on, while later ones benefit from the crowd.
5. **Score (out of 1000):** speed 500, clean decode 300, fix accuracy 200. Then the final broadcast, the transmitter's location, tonight's leaderboard, your streak and flair, and a spoiler-free log to paste in the comments.

## Nights of the week

- **Monday to Saturday ramp:** each day gets harder, from *Clear skies* to *Solar flare*. You get more decoy stations, faster drift and a tighter lock window. Morse is keyed faster with longer words, digits flash more briefly, and painted pictures and words get fainter and broken up by interference.
- **Sunday blackout:** the waterfall goes dark, so you hunt by ear and by the signal needle. Fragments are voice and lamp only, and the night pays a +150 bonus.
- **Night bonus:** harder nights add up to +100 points. Using the scanner forfeits the bonus.
- **Training tapes:** practise on random archived nights at any difficulty, unscored, before or after tonight's run.

## Fair play

- **Server-timed runs:** the clock starts on the server when you first touch the dial.
- **Server-checked decodes:** every attempt is checked and counted on the server, so misses can't be hidden.
- **Hidden transmitter:** the transmitter's position comes from a secret kept only in server Redis, so reading the client code doesn't give it away.
- **One run per player per night:** each listener logs one result a night.
- **Dependencies:** `npm audit` reports 0 vulnerabilities.

## Badges, rivals and the hidden station

- **Badges:** 11 to earn, checked on the server: Bullseye, Clean ear, Early ear, Lights out, Flare rider, Night shift and more.
- **Rival line:** after each run you see who is just ahead of you and by how many points.
- **Hidden station:** every night a second station is on the air. It never shows on the waterfall, so you find it by ear and by the needle. It plays one line of the story and awards Interceptor.

## Logbook

Each night's sign and station goes into your logbook. There are 16 signs to collect across the 30-night arc, and the result screen previews tomorrow's difficulty.

## Reddit-native
- **The station talks back:** each night the app replies on the new post to the previous night's top comment, and the reply shows in the game's intro.
- One post per night from the scheduler (`0 0 * * *` UTC), plus a mod menu item to post it by hand.
- Streak flair: Listener, then Night Listener, Operator, Chief Operator and Ghost Hunter.
- The community map gets better with every listener, and the carrier tone gets more voices on busy nights.
- Spoiler-free share line for the comments: `📻 RX-404 SIGNAL #3 · 812/1000 ▮▮▮▮▯`.
- Past nights' posts become archives showing where the transmitter was.

## Accessibility
- Sound is off until you turn it on, and every puzzle is solvable muted.
- Arrow keys tune (hold Shift for coarse steps).
- Reduced-motion is respected.
- High-contrast palette.

## Run it
Requires Node 22+.
```bash
npm install
npm run login      # log the Devvit CLI into your Reddit account
npm run dev        # playtest on r/rx404_signal_dev (create it first, or change "dev.subreddit" in devvit.json)
npm run deploy     # upload a version
```

## Stack
- Devvit Web 0.15
- TypeScript client (no framework) with Canvas and Web Audio
- Hono server with Redis
- All sound is synthesised. There are no external assets.
