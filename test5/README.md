# flat-view /test5

Test3 and Test4 remain unchanged. The category, song and part screens are based on the current flat-view. The test4 player logic runs in this route's own same-origin iframe, with a separate visual skin. Existing public test4 assets are fetched directly; this does not regenerate or duplicate scores/audio.

- `index.html` / `library.css`: current library shell, small search toggle, and isolated browser preferences.
- `player.html`, `player-boot.js`, `player.js`: static shell, validated pack-JSON loader, and adapted test4 engine. Do not execute remote HTML.
- `player.css` / `player-skin.css`: behavior styles and flat-view visual overrides, respectively.
- `catalog.json`: snapshot for branch previews or an interrupted live catalog request. The production origin prefers the live catalog. No Flat sharing key is stored here or in the test5 source.

Preview from the repository root with `python3 -m http.server 8000 --bind 127.0.0.1`, then open `http://localhost:8000/test5/`. A local copy uses the fallback catalog; the separate public pack host allows cross-origin access to score and audio assets. To test the original Flat fallback from a checkout, open the official Pages deployment instead.

Changes for test5 should be scoped to this directory. Never push unpublished scores, export paths, or access tokens into this public repository.
