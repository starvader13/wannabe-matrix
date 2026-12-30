# Market research: defaults (2026-12-20)

Values marked [estimate] have no primary source; tune by feel.

## Gamepad
- Left stick inner dead zone 0.15, scaled radial (Unity 0.125; XInput 0.24). Right stick 0.15-0.18 scaled radial. Outer dead zone 0.925.
- Camera response curve: power 1.5-2.0 on magnitude [estimate]. Yaw ~200 deg/s, pitch ~140 deg/s at full stick, 0.15-0.25 s ramp [estimate].
- Trigger press point: 0.12 for analog, 0.5 for button use. Hold 0.4 s, tap 0.2 s (Unity).
- Sensitivity sliders at least +/-50% per stick; invert Y off, with separate X/Y invert per stick (XAG 107).
- Rumble on, with a 0-100% slider and an off setting (XAG 110, GAG). Never the only cue.
  - light hit 0.3 weak motor, 80 ms; heavy hit 0.8 strong motor, 200 ms; landing 0.4, 120 ms [estimate].
- Dead zone should be a user slider (worn pads drift up to ~0.24).
- R3 is usually recentre or lock-on; zoom is rare on pads. The owner chose R3 = zoom.

## Stamina
- Re-press after empty plus a lockout until ~30-40% refilled (BotW, Elden Ring). Regen 0.6-1.0 s delay, full in ~3 s [estimate].
- Free-running leaders (Mirror's Edge, Dying Light 2 after 1.24) don't charge stamina for parkour at all.

## Saves
- localStorage in try/catch (Poki requires incognito to work); saveVersion plus migration; on failure fall back to chapter start rather than wipe.
- Save at checkpoints plus visibilitychange-hidden and pagehide. Continue first on the title; confirm before New Game overwrites.
- Safari ITP can evict after 7 days without interaction; `navigator.storage.persist()` helps.

## Mobile
- Floating stick (left half), fixed as an option. Joystick sprint past ~90%.
- Touch targets at least 44pt/48dp; main buttons 64-80 px; size and opacity adjustable; opacity ~0.6 at rest [estimate].
- 30 fps on low tier, 60 on capable devices.
- Initial download 20 MB or less (CrazyGames mobile homepage). Time to gameplay 10 s target, 20 s hard limit.

## Hacking (WD2, Legion, Cyberpunk)
- Regenerating pool with 4-6 slots; hacks cost 1-3 slots.
- 0.5-1.5 s upload; 6-20 s per-hack cooldown.
- A city trace meter brings a Guard response when full.
- Pad: look at a target and tap for the default hack, or hold a bumper for a radial menu. Touch: tap the highlighted object, then a 2-4 button fan.

## Web portals
- **CrazyGames:**
  - Downloads: initial 50 MB or less (20 MB on the mobile homepage); total 250 MB and 1500 files at most.
  - Running: time to gameplay 20 s or less; must run on 4 GB Chromebooks; `user-select: none`.
  - Audio: resume iOS audio on a user gesture.
- **Poki:**
  - Platforms: desktop, mobile and tablet; must save progress; no external requests.
  - Pause: ESC or Space pauses; `gameplayStart`/`gameplayStop` hooks.
  - Size: possibly about 5 MB initial and 8 MB total. This figure came from a secondary snippet, so it is unverified.

Sources: Microsoft XInput/XAG, Unity InputSettings, Game Developer "Doing thumbstick dead zones right", GAG, CoD Mobile blog, MDN storage quotas, Poki and CrazyGames requirements pages, WD2 Prima guide, Cyberpunk wikis.
