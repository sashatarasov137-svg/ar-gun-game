# Zap Squad

Phone tag battles for two, played in iPhone Safari (iOS 16.4 or newer).

1. Open the game's web address on both phones.
2. One player taps **Make a room**. The other types the code and taps **Join**.
3. Both pick a gun: pistol, rifle, shotgun or sniper.
4. Aim at your friend. Hold your phone sideways. When the crosshair turns red, tap anywhere on the screen to shoot (hold for the rifle).
5. Run their health down from 100 to win.

**Flashbang (two per match):** get your friend on your screen and tap **Throwable**. It goes off 1.5 seconds later. If they can see you on their screen at that moment, they are blinded for 3 seconds and can't shoot. If they turn away, they're safe.

On your own? Tap **Practice alone** and fight waves of drones. Turn around to find them, and shoot one before its red light finishes growing or it shoots you. **Throwable** stuns every drone on your screen. You can also practice on a person who says yes.

## Good to know

- Play in a private space, away from stairs and streets. The flashbang shows one big white flash.
- Drones stay in place around you using the phone's motion sensors. If you don't allow motion, they fly past your crosshair instead.
- Camera video stays on your phone.
- The game can tell it sees *a person*, not *which* person.
- Both phones need internet, and the game needs an `https://` address or the camera won't work.

## For developers

There is no build step: the files are the website. `npm install`, then `npm start` to run it locally, or `npm test` for the rules tests.
`node tests/e2e.mjs person.mjpeg empty.mjpeg` plays full matches in Chromium. It needs Playwright and two short 1280x720 MJPEG clips, one with a person in the middle and one without.

Uses [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0) to spot people, [PeerJS](https://peerjs.com) (MIT) to connect phones, and [three.js](https://threejs.org) (MIT) to draw the guns.
