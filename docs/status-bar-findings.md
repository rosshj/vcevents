# iOS 26 status bar: what we can tint, and how to test it

Status: research done, on-device test pending. Test page: `/dev/status-bar`.

## Short version

- **In a Safari tab, `theme-color` does nothing on iOS 26.** That's why our
  current dimming (our `useThemeColor` hook and Silk's `themeColorDimming`) never shows.
- **Safari colours the top bar from a fixed or sticky element at the top
  edge**, or from the page background if there isn't one.
- **It only re-checks that colour when such an element is added or removed,
  or on load and toolbar changes.** Recolouring an element in place, or
  animating it, is probably ignored.
- **Installed to the home screen, we have full control.** With our existing
  `black-translucent` + `viewport-fit=cover` settings, the page draws under
  the status bar, so whatever is painted at the top is the status bar, live
  and animatable.

## Update: the top-bar redesign

The sticky frosted header (the `backdrop-blur` that blocked tinting, below)
is gone. What sits at the top now:

- The section title scrolls with the page; the 44px menu / back buttons are
  `position: fixed` but far narrower than 90% of the viewport, so Safari
  doesn't sample them. In a tab the bar therefore takes the body
  background, which is the page colour (light `#ffffff`, dark `#0c0a09`).
- A fixed strip in the page colour, `env(safe-area-inset-top)` tall, keeps
  scrolled content out from under the clock in the home-screen app. In a
  tab the inset is 0, so the strip is 0px and never qualifies.
- `themeColor` is now emitted per colour scheme (`app/layout.tsx`), a
  forced Light/Dark choice rewrites both metas (`lib/theme.ts`), and
  `useThemeColor` restores whatever each meta held before (pass: house
  colour; scanner: black).

## What Safari 26 does in a tab

From WebKit's source (`LocalFrameView::fixedContainerEdges`,
`PageColorSampler`), read on `main`; the shipped 26.x build may differ:

- It hit-tests the top centre of the page, 4px in, and walks up to the first
  `position: fixed` or `sticky` ancestor.
- That element must be at least 90% of the viewport wide and over 10px in
  both directions.
- Only `background-color` counts. Element `opacity` is ignored, and elements
  under 0.1 opacity are skipped.
- Any `backdrop-filter` in the chain gives "multiple colours", so no tint.
  **Our sticky AppShell header uses `backdrop-blur`, so it blocks tinting on
  every screen that has it.**
- Translucent backgrounds (alpha under 0.75) are blended over the page
  background colour, not over what's actually underneath.
- A full-screen, childless, translucent fixed element is treated as a dimming
  scrim, and an existing top colour is kept rather than replaced.
- With nothing qualifying, the bar takes the body (then html) background.

Re-sampling seems to happen on load, when a fixed/sticky element is added or
removed, when toolbar insets change, and when a sticky element starts
sticking. Style-only changes don't appear to trigger it (inferred from the
source and matching third-party reports).

## Home-screen app

- `black-translucent` + `viewport-fit=cover` (both already set in
  `app/layout.tsx`) puts the page under the status bar. Our pixels are the
  bar.
- iOS 26.1 reportedly broke this (opaque bar); reportedly fixed in 26.2 (WebKit
  bug 301994, from search snippets only).
- Manifest `theme_color` is reported not to apply on 26.1.

## Recommendation

1. **Home-screen app:** rely on page pixels. Per-screen tint is just the
   full-bleed background; sheet dimming is the fixed scrim; the scanner's
   black sheet covers the top. All animate.
2. **Safari tab, per-screen tint:** keep painting html/body, and give the
   sticky header an opaque `background-color` with no `backdrop-filter` (we'd
   lose the frosted header in tabs only).
3. **Safari tab, scanner:** mount a full-width opaque black fixed strip when
   the scanner expands, unmount on collapse.
4. **Safari tab, sheet dimming:** mount/unmount a fixed strip in the
   pre-mixed dim colour on open/close. Expect a jump, not a fade. Drop the
   per-frame theme-color animation.

Nothing changes until the test below confirms it on a real phone.

## How to test (about 2 minutes)

Open `/dev/status-bar` once in a Safari tab and once from the home-screen
icon. Tap **Reset** between tests. The dark panel at the top shows the active
technique, display mode, safe-area inset and user agent, so a screenshot
carries the context.

| Tap | Tells us |
|---|---|
| A1, A2 | Any change = theme-color still works (not expected in a tab) |
| B | Tinted bar = page-background fallback works. If not, retry with Nudge on |
| C2 Red | Red bar = fixed-element sampling works |
| C2 Blue (second tap, Remount off) | Bar stays red = style-only changes are ignored |
| C2 with Remount on | Bar follows now = mount/unmount is the mechanism to use |
| C1 | Tests the 10px minimum (the strip is only 6px in a tab) |
| D1 | Grey bar = translucent colour blended over the page background |
| D2 vs D3 | Whether an rgba scrim dims and an opacity scrim doesn't. Try each after Reset and after C2 |
| E | Sticky vs fixed |
| Animate on, then B or C2 | Whether the bar follows a transition, jumps, or ignores it |
| Home-screen run | Safe-area top above 0 and D2 dimming the clock area = full control |

## Sources

- WebKit source: `Source/WebCore/page/LocalFrameView.cpp`,
  `PageColorSampler.cpp`, `Page.cpp` on github.com/WebKit/WebKit
- github.com/joe-bell/skills — apple-web-app theme-color-and-status-bar notes
- github.com/cole-titze/nhl-odds/issues/101
- github.com/Huxpro/hux.pro/pull/92
- Search snippets only (sites blocked from the research environment):
  bugs.webkit.org 301994 and 316008, benfrain.com on iOS 26 tab tinting,
  1ar.io on Safari 26 Liquid Glass, medienbaecker.com "The web behind glass",
  firt.dev PWA iOS notes
