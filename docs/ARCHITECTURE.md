# How PeekPane works

Plain JavaScript, with no build step or dependencies.

```
web page                 extension                       preview
content.js  --------->  background.js  <-------------  viewer.html
(finds links, holds     (messages, frame rule,          (toolbar + sandboxed
 the panel)              windows, menus, state)          iframe with the site)
                                                          frame.js runs in the site
```

1. `content.js` finds a link and adds a closed shadow-root panel holding `viewer.html`.
2. `background.js` adds temporary rules that remove the headers that block framing. They cover only that tab, only frames, and only what the viewer loads or a previewed site loads from itself. They go away when the last preview closes.
3. `viewer.html` loads the site in a sandboxed iframe that cannot navigate the user's page.

| File in `extension/` | Loaded | Job |
|---|---|---|
| `defaults.js` | always | Default settings, Basic-mode values, on/off check, shortcuts |
| `content.js` | always | Link detection, eye button, opening, closing, next/previous |
| `frame.js` | always, in all frames | Talks to the viewer, reports the address, forwards shortcuts |
| `background.js` | when needed | Frame rule, state, preview window, split view, menus, screenshots |
| `viewer.*` | per preview | Toolbar, site frame, failure notice, desktop/fit/mobile sizes |
| `advanced.js` | Advanced only | Key + hover, long press, double-click, drag, click outside |
| `layouts.js` | Advanced only | Left/right/floating, resize, pin, page dim/blur, remembered sizes |
| `links.js` | Advanced only, and the worker | Link addresses, tracking tags, search addresses |
| `page-list.js` | Advanced only | Opens the link list, draws viewed and starred marks |
| `list.*` | when opened | Link list, launcher, Saved links page, link check, export |
| `viewer-tools.js` | Advanced only | Back/forward, pin, star, note, auto-advance, early loading, Tools menu, images |
| `tools.js` | when a tool is used | Reader, video focus, scroll sync, history inside the site |
| `popup.*`, `options.*`, `settings.*` | when opened | Settings screens |

## Key decisions
- **Messages between page and viewer go through `background.js`**, so a web page cannot forge them.
- **Settings use `storage.local`, not sync.** Open-preview state uses `storage.session`.
- **On/off order:** this page, then the whole site, then "Every website".
- **After an update,** old scripts disable themselves and new ones are added to open pages.
- **Minimum browser is Chrome 123.** Browser split view needs 155 and otherwise falls back to the window.
- **When a site moves on to another site, the viewer loads that address** (`navigate` in `frame.js`). This way a previewed site can never embed a site that forbids it.
- **Outside services are used only on request:** Translate (Google) and web search (the chosen engine).
- **Each remembered link is its own `storage.local` entry** (`link:<address>`), written only by `background.js`. Link-check results last until the browser closes.
- **Marks are drawn in a closed shadow root, not on the links,** so a page cannot learn which links you viewed or starred. Filtering happens in our own list for the same reason.
- **`list.html` shows nothing unless `page-list.js` opened it,** in case a page embeds it.
