# Digital Tasbeeh — Journey of Dhikr

## What changed
- Replaced the previous mountain-jumping parkour mode with a peaceful, simple 3D garden exploration prototype.
- Added a modestly dressed traveler character, garden paths, trees, a stream, arches, lanterns, Dhikr collectibles and wisdom boards.
- Added mobile direction-pad controls and keyboard controls (WASD / arrow keys). Press Interact or E to collect a nearby token / open a wisdom board.
- Added eight discoveries in the first Peaceful Garden world.
- Game discoveries are stored locally under `mhs_journey_of_dhikr_v1`; they do not update the Tasbeeh counter or Firebase.
- Dhikr audio is manual-play only. The user must press Play Dhikr. Audio mute is independent of the normal Tasbeeh counter.
- Updated the service-worker cache version so browsers can fetch the updated game files.

## Important preservation note
`app.js` and `firebase-config.js` are unchanged from the uploaded source ZIP. The Firebase configuration, authentication, Firestore/database logic, Tasbeeh counter and Tasbeeh history were not intentionally edited.

## How to test locally
1. Extract this ZIP into a folder.
2. Open a terminal in that folder.
3. Run a local static server, for example: `python -m http.server 8000`
4. Open `http://localhost:8000` in Chrome.
5. Sign in / open the app, then choose **Enter Game Mode**.
6. Use WASD / arrow keys or the on-screen directional pad. Move near a glowing token or wisdom board and tap **Interact**.

Do not open `index.html` directly with `file://`; ES modules and service workers require an HTTP(S) origin.

## Current limitations
- Three.js is loaded from jsDelivr, so the first 3D game launch requires an internet connection.
- The three human-recorded Dhikr clips are streamed from Wikimedia Commons; playback requires internet and depends on the browser/device.
- Only Alhamdulillah, Allahu Akbar and Astaghfirullah have mapped recordings in this version. Other phrases are not assigned inaccurate audio.
- The prototype includes one garden world and two wisdom boards. Additional worlds, quiz, favorites, a full tips library and real recorded ambient nature sounds are not included yet.
- No real-device WebGL / mobile audio test has been performed in this environment. Please test locally on your phone before publishing.
- No Netlify deployment has been performed.

## Attribution for Dhikr recordings
- Alhamdulillah and Astaghfirullah: ArabicAudios, CC BY-SA 3.0.
- Allahu Akbar: Assem Khidhr, CC BY-SA 4.0.
- Source file pages are documented in the source code comments / previous project README.
