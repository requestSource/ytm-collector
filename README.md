# YTM Collector

Browser console script that collects your liked/saved tracks from YouTube Music into a downloadable text file.

## What it does

- Scrolls through your YT Music library and extracts all tracks
- Cleans up video title noise: `(Official Video)`, `[Lyrics]`, `(Audio)`, `(Remastered)`, `(HD)`, etc.
- Strips `-Topic` and `VEVO` from channel names to get real artist names
- Deduplicates on the fly
- Shows live progress with track count and progress bar
- Downloads results as `.txt` (Artist - Title) or `.csv` (Artist, Title, Album, Channel)

## Usage

1. Open [YouTube Music](https://music.youtube.com/) and navigate to your liked songs or any playlist
2. Open browser DevTools (`F12` or `Ctrl+Shift+J`)
3. Paste the contents of `ytm-collector.js` into the Console tab
4. Press **Start** in the floating panel
5. Wait for auto-scroll to finish — the `.txt` file downloads automatically

## Controls

| Button | Action |
|--------|--------|
| **Start / Resume** | Begin or continue auto-scrolling |
| **Pause** | Stop auto-scroll, switch to manual mode |
| **Finish now** | Stop and finalize immediately |
| **Download .txt** | `Artist - Title` per line (for Soulseek/Nicotine+) |
| **Download .csv** | Full data with Artist, Title, Album, Channel |
| **Auto-save** | Checkbox — auto-download `.txt` when collection finishes |
| **x** | Close and remove the panel |

## Output format

**TXT** — one track per line, ready for Soulseek wishlist import:
```
Cypress Hill - Hits from the Bong
House Of Pain - Jump Around
The Cure - Just Like Heaven
```

**CSV** — full metadata:
```csv
Artist,Title,Album,Channel
"Cypress Hill","Hits from the Bong","Black Sunday","Cypress Hill"
```

## How it works

- Targets `ytmusic-responsive-list-item-renderer` elements in the DOM
- Marks processed elements with `data-ytm-col` attribute to avoid re-scanning (O(new) per tick instead of O(all))
- Scrolls to bottom, waits for YT Music to load the next batch, extracts, repeats
- Detects total track count from page text for progress estimation
- Uses incremental UI updates during scroll (updates text nodes directly instead of rebuilding DOM)
- Stops after 8 consecutive stale rounds (no new tracks loaded)

## Config

Tune timing constants at the top of the script if needed:

```js
const CFG = {
  waitAfterJump: 200,    // ms after scroll before extracting
  waitForBatch: 600,     // ms to wait when no new tracks appear
  maxStaleRounds: 8,     // consecutive empty rounds before stopping
  settlePasses: 2,       // final extraction passes
  settleTickMs: 150      // ms between settle passes
};
```

## License

MIT
