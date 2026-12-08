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
