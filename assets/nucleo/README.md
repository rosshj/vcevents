# Nucleo icons

Licensed Nucleo icons (nucleoapp.com/license). Do not copy the full library into this repo.

## Family

**Nucleo Core, outline, 24px.** It is the closest match to the current Lucide set: 24px grid, 2px stroke. Every icon comes from it except `shield-alert`, which Core doesn't have and comes from **Nucleo Sharp, outline, 24px**.

The files are copied unmodified from the bundle (`vanilla-bundle.zip`, `nucleo-vanilla` v0.1.14).

### Bundle layout

```
vanilla-bundle/
├── manifest.json          families: core, ui, sharp, micro, pixel
├── core/
│   ├── icons.json         metadata: id, label, fills, sizes, tags
│   └── icons/<id>.svg     19,128 files (outline + glyph, 24/32/48px)
├── ui/      icons.json, icons/   (18px and 12px; outline, glyph, duo)
├── sharp/   icons.json, icons/   (outline 24px)
├── pixel/   icons.json, icons/   (outline 24px)
├── micro/   icons.json, icons/   (glyph 20px)
├── mcp/     src/, dist/          (nucleo-icons MCP server)
└── skills/  nucleo-icons, nucleo-family, nucleo-customize, nucleo-migrate
```

Files are named by numeric id. Use `icons.json` to map a label plus style and size to an id. For example, Core outline 24px `trash` is `core/icons/3904.svg`.

### Markup

- `viewBox="0 0 24 24"`, `width="24" height="24"`.
- Themeable: every shape uses `stroke="currentColor"`, or `fill="currentColor"` for dots. No colours are hard-coded.
- Stroke width: Core files use `stroke-width="var(--nucleo-stroke-width, 2)"`. They also use `stroke-linecap="var(--nucleo-stroke-linecap, square)"` and `stroke-linejoin="var(--nucleo-stroke-linejoin, miter)"`. So the default is 2px with square caps and miter joins, and you can override any of them with CSS custom properties. To match Lucide's rounded look, set `--nucleo-stroke-linecap: round; --nucleo-stroke-linejoin: round`.
- `shield-alert` (Sharp) hard-codes `stroke-width="2"` and `stroke-linecap="square"`, so the CSS variables don't affect it.
- Some shapes carry `data-color="color-2"` (the secondary colour slot). This does nothing unless you style it.

## Icons

44 files: 42 from Core, 1 substitute from Sharp, and 1 extra (`check-double`). One requested icon is missing (`qr-code-off`).

| Semantic name | Nucleo source (label → bundle path) | Notes |
|---|---|---|
| calendar | core outline 24 `calendar` → `core/icons/2393.svg` | Plain calendar. `calendar-event` (2398) is an alternative with a marked day. |
| calendar-plus | `calendar-plus` → `core/icons/23743.svg` | |
| camera-off | `camera-slash` → `core/icons/2404.svg` | |
| check | `check` → `core/icons/2485.svg` | |
| circle-check | `circle-check` → `core/icons/2488.svg` | |
| chevron-down | `chevron-down` → `core/icons/3235.svg` | |
| chevron-left | `chevron-left` → `core/icons/3236.svg` | |
| chevron-right | `chevron-right` → `core/icons/3237.svg` | |
| chevron-up | `chevron-up` → `core/icons/3238.svg` | |
| user-circle | `circle-user` → `core/icons/2515.svg` | |
| clipboard-list | `clipboard-notes` → `core/icons/3325.svg` | Core has no clipboard-list. This is a clipboard with lines. |
| crown | `crown` → `core/icons/2640.svg` | |
| file-upload | `file-upload` → `core/icons/34388.svg` | |
| keyboard | `keyboard` → `core/icons/3070.svg` | |
| pencil | `pencil` → `core/icons/3383.svg` | |
| plus | `plus` → `core/icons/3658.svg` | |
| qr-code | `qrcode` → `core/icons/2222.svg` | |
| refresh | `refresh-2` → `core/icons/20757.svg` | Two arrows, like RefreshCw. `refresh` (3511) has one arrow. |
| scan-barcode | `barcode-scan` → `core/icons/2220.svg` | Barcode with a scan line, no corner brackets. `scan-target` (3577) has brackets only. |
| magnifier | `magnifier` → `core/icons/4068.svg` | |
| share | `nodes-3` → `core/icons/3622.svg` | Three nodes, the closest to Share2. Alternatives: `share-right` (3625), or `upload` (3949), which looks like the iOS share icon. |
| shield-alert | **sharp** outline 24 `shield-alert` → `sharp/icons/1742.svg` | **Substituted family.** Core only has shield, shield-check, shield-lock and shield-user. The Sharp version has the same 2px stroke and square caps, but a slightly more angular shield. |
| sparkles | `sparkle-3` → `core/icons/34800.svg` | A large and a small star, the closest to Lucide Sparkles. |
| trash | `trash` → `core/icons/3904.svg` | |
| triangle-warning | `triangle-warning` → `core/icons/2116.svg` | |
| trophy | `trophy` → `core/icons/3929.svg` | |
| undo | `undo` → `core/icons/3943.svg` | A curved back arrow rather than Undo2's U-turn. |
| user-check | `user-check` → `core/icons/2079.svg` | |
| user-plus | `user-plus` → `core/icons/2078.svg` | |
| user-xmark | `user-xmark` → `core/icons/2080.svg` | |
| users | `users` → `core/icons/3300.svg` | |
| xmark | `xmark` → `core/icons/3662.svg` | |
| copy | `copy-2` → `core/icons/2602.svg` | Two overlapping sheets. Core's `copy` (2603) is a single box. |
| monitor | `monitor` → `core/icons/2692.svg` | |
| sun | `sun` → `core/icons/2339.svg` | |
| moon | `moon` → `core/icons/3276.svg` | |
| code | `code` → `core/icons/2566.svg` | |
| chart-bar | `chart-2` → `core/icons/2468.svg` | Three bars. `chart` (2466) is similar. |
| link | `link` → `core/icons/3137.svg` | Included as requested. For "already checked in", `check-double` below is probably the better glyph. |
| check-double | `check-double` → `core/icons/25726.svg` | **Extra.** Two ticks, suggested for "already checked in" (a duplicate) instead of `link`. `repeat-2` (3519) is another option, but it reads as "loop". |
| qr-code-off | — | **Missing.** No family (Core, UI, Sharp, Pixel or Micro) has a QR code with a slash or ban. Options: `qrcode` plus an `xmark` badge, or `triangle-warning`. |
| ellipsis | `dots` → `core/icons/3218.svg` | Horizontal dots. `circle-dots` (33277) is the circled version. |
| clock | `clock` → `core/icons/3885.svg` | |
| signal-off | `wifi-off` → `core/icons/4024.svg` | Core has no signal-slash. |
| log-out | `rect-logout` → `core/icons/3155.svg` | Door frame with an arrow, like Lucide LogOut. `circle-logout` (2528) and `arrow-door-out-2` (3153) are alternatives. |

Unless the source says **sharp**, every icon is Core outline 24px.
