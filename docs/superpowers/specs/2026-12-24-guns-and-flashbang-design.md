# Realistic guns and flashbang: design

**Asked for:** keep it realistic, guns only (no cartoon blasters or gadgets), plus a flashbang that compares both screens: if the attacked player sees it when it goes off, they are blinded and cannot shoot.

**How the screens are compared:** the phones cannot measure where they are, so each checks its own camera.
- At the throw, the thrower's phone must have a person on screen, or the flashbang lands nowhere useful.
- 1.5 s later it pops. The other phone checks whether a person is on *its* screen. Seen: blind for 3 s. Not seen: safe.
- Other ways considered: compass headings (too inaccurate indoors) and true shared AR (Safari can't).

**Builder's calls**
- Health is 100. Pistol 20 damage, rifle 12 (hold to fire), shotgun 60/30/10 by distance, sniper 70 scoped or 35 unscoped.
- Shotgun distance is a guess from how tall the person looks on screen.
- Two flashbangs per match. In practice mode it can blind you, so you can try looking away.
- The white-out is one smooth flash, never a flicker, and red hit flashes and muzzle flashes are limited to under 3 per second, for people sensitive to flashing.
- Guns are our own generic 3D models, with no real brands.
