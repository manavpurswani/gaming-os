# Couch design direction

Couch is seen from a sofa, three metres away, in a dark room, driven by a controller.
The game art does the talking. The chrome stays quiet, neutral and big.

## What we take from each reference (principles, not looks)

| Reference | What we take | What we leave |
| --- | --- | --- |
| Apple tvOS focus engine | The focused thing lifts toward you: it scales up, casts a deeper shadow, tilts a little with the direction you moved and catches a moving highlight. Unfocused things are quieter. Focus is never a ring alone. | Glass materials, the Siri Remote touch tilt, any Apple look. |
| tvOS layout and type guidance | Content inset 60pt top and bottom, 80pt at the sides of a 1920x1080 screen. 40pt between columns, at least 100pt between rows. Body text 29pt, never under 23pt. ([Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Focus and selection](https://developer.apple.com/design/human-interface-guidelines/focus-and-selection)) | Their exact grids. Our rows are sized by the art. |
| Steam library assets | Every game has three pieces of art: a 600x900 capsule, a 3840x1240 hero with no text in it (critical content inside the centre 860x380), and a transparent logo 1280 wide or 720 tall that sits on the hero, bottom left or centred. Couch uses all three and lays the logo over the hero the same way. ([Library assets](https://partner.steamgames.com/doc/store/assets/libraryassets)) | Steam's library layout. |
| Steam Big Picture (2023) | A big Continue tile first, playtime and last played next to the art, filtering the library without a second screen. | Its sidebar and menus. |
| PS5 home | Moving along a row swaps a full-bleed hero and logo behind it with a calm crossfade. | Its card shapes and colours. |
| Nintendo Switch | Every move answers at once, with a short click you can turn off. Snappy, never floaty. | Its sounds. Couch's are synthesised from scratch. |

## Palette

Near-black ground with a cool tint, so any game's art sits well on it. Ink is warm white. One accent, a clear cyan, means "act here" (the Play button, the selected chip, the focus edge on non-art controls). The focused game's art tints the whole screen through the hero, so the chrome never needs its own colour.

- ground `#07080b`, surface `#12141a`, raised `#1b1f28`
- ink `#f2f3f5`, muted `#a4acbb` (7:1 on ground)
- accent `#4fd8eb`, accent ink `#03161a`
- warn `#ffc65c`, good `#5ed69a`

## Type

- Display and UI: Plus Jakarta Sans (already bundled, OFL), heavy weights for titles, tight tracking.
- Numbers that matter (clock, playtime, PIN): JetBrains Mono, tabular.
- 1rem is 22px at 1080p and scales with the screen; body text is 1.3rem (29px) and nothing is under 1.05rem (23px).

## Motion

All Framer Motion, transform and opacity only. Manu asked for animation that feels alive, so focus moves are animated, but they must never slow anyone down.

- Focus: a spring (stiffness 520, damping 34), about 150ms to settle. Scale 1.08, lift 6px, shadow deepens, tilt up to 4 degrees toward the direction of the move, settling back to flat. A highlight sweeps across the tile once (220ms). Interruptible: a new move retargets the spring, nothing queues. Holding the d-pad repeats every 110ms and the springs keep up.
- Hero: the backdrop and logo crossfade (220ms) when focus rests for 160ms, so scrolling fast never flickers. When nothing has been pressed for 8 seconds, the hero drifts slowly (Ken Burns, 1.00 to 1.06 over 20s), and stops the moment you press anything.
- Launch: the focused tile grows into the full-screen hero (shared layout), the logo settles in, then "Opening…".
- Pages: game page and dialogs slide 12px and fade in under 220ms.
- Reduced motion: no tilt, no sweep, no drift, no shared-layout growth. Focus shows by scale and the bright edge only. Everything shows its finished state.

## Sound

Four short sounds, synthesised with WebAudio when they play (no files): move (a soft 1.2kHz tick, 25ms), select (two rising notes), back (one falling note), launch (a low swell). On by default at a low level; a switch in Settings turns them off.

## Screens

Home, game page, library grid, Watch & listen, search, settings, profiles and kid mode, power menu, launch, idle, and the empty, loading and error states. The phone remote is a controller app: real gamepad layout, haptics through the Vibration API where the phone has it, a full-screen touchpad, and the keyboard.

## Phone remote

The phone is a controller, so it should feel like one:

- **Remote:** a click wheel with OK in the middle, round Back, Home and Play/pause buttons, and a volume rocker.
- **Gamepad:** the offset layout that most PC controllers use.
  - Held upright: the shoulder buttons at the top, then the left stick beside the face buttons, then the d-pad beside the right stick.
  - Turned sideways: each half goes under its own thumb.
  - Each stick sits in a well, and its cap springs back to centre when you let go.
- **Presses:**
  - Every press squashes to 92% and lights up from inside.
  - Where the browser supports the Vibration API, it buzzes for 8 to 16 ms. Android browsers do; iPhone Safari doesn't.
- **Touchpad:** it sends one move per frame with pointer acceleration, and a soft light follows your finger.

## Measured

- At 1080p with 4x CPU throttling, in headless Chromium with a software GPU, over d-pad moves, a game page and a launch:
  - 58.9 fps on average
  - 16.7 ms frames at the 95th percentile
- Tiles are memoised, so a focus move re-renders only the two tiles whose state changed, not every row.
- Still to measure: a real GPU on a real box.
