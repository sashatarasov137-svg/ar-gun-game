# Zap Squad

Phone laser tag for two, played in iPhone Safari (iOS 16.4 or newer).

1. Open the game's web address on both phones.
2. One player taps **Make a room**. The other types the code and taps **Join**.
3. Aim at your friend. When the crosshair turns orange, tap **FIRE**.
4. Five hits and you're out. Ten shots, then reload.

On your own? Tap **Practice alone** and aim at anyone who says yes.

## Good to know

- Camera video stays on your phone.
- The game can tell it sees *a person*, not *which* person.
- Both phones need internet, and the game needs an `https://` address or the camera won't work.

## For developers

There is no build step: the files are the website. `npm install`, then `npm start` to run it locally, or `npm test` for the rules tests.
`node tests/e2e.mjs person.mjpeg empty.mjpeg` plays full matches in Chromium. It needs Playwright and two short 1280x720 MJPEG clips, one with a person in the middle and one without.

Uses [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0) to spot people and [PeerJS](https://peerjs.com) (MIT) to connect phones.
