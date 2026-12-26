# Security

## Reporting a problem
Please report security problems privately, with **Report a vulnerability** under this repository's **Security** tab. Don't open a public issue. Include the steps to reproduce it and your browser version.

Only the latest version receives fixes.

## How previews are contained
- The previewed site runs in a sandboxed frame. It cannot navigate your tab.
- Headers that forbid framing are removed only in the tab with a preview, only for frames, and only until the preview closes. This applies to addresses PeekPane loads and to a previewed site loading its own pages. Other sites embedded inside a preview keep their protection.
- Messages between the page, the panel and the site go through the extension's background worker, so a web page cannot forge them.
- PeekPane ignores clicks and keys that a page's scripts fake.
- Viewed and starred marks are drawn where the page's scripts cannot read them.
- Link checking skips local network addresses when the list comes from a public page.

## Known limits
- A previewed site loses its own `Content-Security-Policy`, so it has less protection against script injection than in a normal tab. Use **Window** or **Tab** for passwords and payments.
- A website can detect that PeekPane is installed.

`test/security.mjs` covers the main rules above.
