# Zap Squad: design

**Goal:** an original two-player laser tag game that runs in iPhone Safari, for fun with friends and family.

**Agreed rules**
- One player makes a room, the other joins with a short code.
- Camera view, crosshair, health bar, ammo, FIRE button.
- A shot hits when a person is under the crosshair.
- 5 hits and you're out. 10 shots, then reload.
- Laser flash, sounds, red screen when hit.

**Approaches:** Home Screen web app (picked: free, no Mac), web game wrapped as an app (possible later), native Swift app (needs a Mac).

**Builder's calls**
- Plain HTML/CSS/JS with no build step, so any HTTPS static host works.
- The person detector runs on the phone. Video is never sent anywhere.
- Phones connect directly (PeerJS/WebRTC). The room maker's phone runs the rules, so both phones always agree.
- Reload takes 1.5 seconds.
- Practice mode: 5 hits on any person, no second phone needed.
- A content security policy blocks the detector library's usage reporting to Google.

**Not doing now:** telling people apart, more than 2 players, true AR, vibration, accounts.

**Known limits:** anyone in view counts as a target; needs iOS 16.4 or newer; both phones need internet.
