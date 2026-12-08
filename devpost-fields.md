# Devpost fields for RX-404: SIGNAL (copy and paste)

## Project overview

**Project name:** RX-404: SIGNAL

**Elevator pitch** (under 200 characters):
A shortwave mystery that lives in your subreddit. Tune a real-feeling radio, decode the night's broadcast by ear, and triangulate the transmitter with every other listener.

**Thumbnail:** docs/devpost/thumbnail.png

---

## Project details: About the project (paste as Markdown)

## Inspiration
Every night at midnight something switches on at an abandoned relay station, and the only people who can hear it are the members of your subreddit.

RX-404: SIGNAL is a port of my own browser game, *RX-404 Dead Frequencies*. That game was a single-page shortwave tuning toy. I rebuilt it for Reddit around one question: what if a whole community had to find the same ghost signal together?

## What it does
Each night is a new **Transmission**, one of 30 in a running story. A night takes about 2 minutes:

1. **Hunt.** Turn the knob, or drag across the live waterfall spectrogram, to find three fragments of tonight's broadcast hidden on the dial. Decoy stations (a jazz station from another decade, a fishing fleet arguing about nets) are there to fool you, and the real station drifts.
2. **Decode.** Each fragment is a different kind of puzzle:
   - a numbers voice reading digits,
   - a morse lamp keying a word,
   - words written into the static,
   - a picture painted into the waterfall that you have to recognise.
3. **Triangulate.** Finishing gives you a bearing from your listening post. Every listener's bearing is drawn on a shared map of the coast, and the lines cross where the crowd agrees. Tap where you think the transmitter is.
4. **Talk back.** The top comment on tonight's post gets answered in public by the station the next night.

## Why it's a daily game, not a one-off
- **A 30-night story.** Each night's broadcast reveals the next line, and the full log is archived in the post.
- **The week has a shape.** Monday is clear skies. By Saturday's *solar flare* you get more decoys, faster drift, quicker morse and digits that only flash.
- **Sunday is a blackout.** The waterfall goes dark and you tune by ear and by the needle alone, for a +150 bonus.
- **A hidden second station** is on the air every night. It never shows on the waterfall, so you can only find it by listening. It reads one extra line of the story.
- **Things to collect:** 16 signs in your logbook, 11 badges (Bullseye, Lights out, Interceptor, Night shift…), and a streak shown as subreddit flair.
- **Rivals:** after every run you see who is just ahead of you on tonight's board.
- **Training tapes** let you practise on old nights between transmissions.

## What makes it Reddit-native
- **The community is the instrument.** Every listener adds a line to tonight's map, so the more of the subreddit that plays, the clearer the answer gets.
- **The station reads the comments,** answering the top comment from the night before in public.
- **Streak flair** shows how long you've stayed tuned in.
- **The share line** copies a spoiler-free log for the comments.
- **The inline feed post** shows a live, animated waterfall so the post moves in the feed.

## How we built it
- **Platform:** Devvit Web 0.15.7. The client is vanilla TypeScript with Canvas 2D for the waterfall and the map, and Web Audio for static, the carrier chorus, morse and chimes. Speech synthesis voices the numbers. The server is Hono with Redis.
- **Every night is generated from a seed,** so all players get the same night with no content pipeline.
- **Fair play is enforced on the server:**
  - runs are timed on the server,
  - every decode attempt is checked and counted there,
  - the transmitter's position comes from a secret only the server knows,
  - each player gets one run a night.
- **Two Devvit jobs:** a scheduler posts the new transmission at midnight UTC, and the station's reply is posted as a comment.
- **Accessibility:**
  - every sound puzzle also works visually (the lamp and flashed digits),
  - reduced motion is respected,
  - the dial is a labelled range input that works with the arrow keys.
- `npm audit` reports 0 vulnerabilities.

## Challenges
- **Keeping the waterfall readable as a puzzle.** It has to hide the station but still be fair. Decoys, a faint flickering carrier that brightens as you get close, and drift solved it.
- **Making a solo 2-minute run add up to a shared result.** Bearings with a margin of error give exactly that: each run is imperfect alone and accurate together.

## What's next
More story arcs after night 30, special guest stations run by subreddit moderators, and a weekly "full room" night where the station only comes in clearly if enough listeners tune in at the same time.

---

## Project details: other fields

**Built with:** devvit, devvit-web, typescript, html5-canvas, web-audio-api, speech-synthesis, hono, redis, vite, reddit-api

**"Try it out" links:**
- the demo post link (from your friend's subreddit)
- https://github.com/AryanMashalkar/rx404-signal

**Image gallery:** upload in this order:
1. docs/devpost/thumbnail.png
2. docs/devpost/gallery1.png (hunt, decode, triangulate)
3. docs/devpost/gallery2.png (log slip, leaderboard, map, badges)
4. docs/devpost/gallery3.png (intro, blackout night, training tape)

**Video demo link:** the YouTube link once the trailer is recorded (optional but worth about +15)

---

## Additional info

- **Sponsor / Special prizes:** Best Ported Game. Also tick the Feedback award if you fill in the survey.
- **Reddit username:** your friend's username, plus yours only if that account is in good standing (the banned ones are not).
- **developers.reddit.com app page:** https://developers.reddit.com/apps/rx404-signal (or whatever name he ended up with)
- **Link to test post:** the public demo post URL in his subreddit
- **Nominate a most helpful user:** leave blank unless someone in r/Devvit actually helped you
- **Is this submission a ported game?** Yes
- **Original game:** https://github.com/AryanMashalkar/last-transmission (RX-404 Dead Frequencies, built Nov 2026)
