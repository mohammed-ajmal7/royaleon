# Royaleon game art and sound

Royaleon is an unofficial fan tool. The files below are Clash Royale art and sound owned by Supercell and used under its [Fan Content Policy](https://supercell.com/en/fan-content-policy/), which does not allow commercial use without permission. This project is not affiliated with, endorsed, sponsored or specifically approved by Supercell.

| Folder | Contents | Source |
| --- | --- | --- |
| `app/` | Navigation emblems, crowns, trophies, currencies | Clash Royale game sprites |
| `ui/` | Interface icons: search, locks, chests, arrows, medals, King emotes | [smlbiobot/cr-assets-png](https://github.com/smlbiobot/cr-assets-png) |
| `ui/wild-*`, `ui/crystal`, `ui/boost-potion` | Magic Items | [Clash Royale Wiki](https://clashroyale.fandom.com) |
| `stats/*.webp` | Card-stat icons: damage, hitpoints, range, speed | [smlbiobot/cr-assets-png](https://github.com/smlbiobot/cr-assets-png) |
| `../game-art/cards/` | Transparent character renders, one per card, named by lowercase card name | [Clash Royale Wiki](https://clashroyale.fandom.com) |
| `../game-art/characters/` | The same renders at twice the size, used everywhere but thumbnails | [Clash Royale Wiki](https://clashroyale.fandom.com) |
| `../game-art/hd/` | Official card pictures, cleaned and enlarged to 570 × 840 with Real-ESRGAN. File names are `c`, `e` or `h` (card, Evolution, Hero) plus the first nine characters of the official file name, listed in `src/lib/hdArt.ts` | Official Clash Royale API |
| `../sfx/` | Button, tab, swipe, card and crown sounds | [RoyaleAPI/cr-api-assets](https://github.com/RoyaleAPI/cr-api-assets) |
| `../brand/royaleon-cursor*.png` | Sword pointer: idle, hover and press, at 1x and 2x | [smlbiobot/cr-assets-png](https://github.com/smlbiobot/cr-assets-png) |
| `elixir/*.svg` | Vector icons drawn for Royaleon | Original |

Sprites were trimmed, resized and converted to WebP. Those under 200px were then enlarged to twice the size with Real-ESRGAN, so they stay sharp on high-density screens. `ui/sun` and `ui/moon` are recoloured game shapes.

## Where they are used

- `src/components/GameGlyphs.tsx`: every interface icon. Add new icons here.
- `src/lib/statAssets.ts`: maps stat labels and elixir costs to files.
- `src/lib/arenaSound.ts`: maps each control type to a sound. Set `data-sfx="coins"` on a control to override its sound.

Icons are decorative. Always pair one with a text label or an `aria-label`.
