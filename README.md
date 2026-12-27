<p align="center">
  <img src="PeekPane_GIF_Github.gif" width="420" alt="PeekPane logo: a link opening in a side panel">
</p>

<h1 align="center">PeekPane: link preview extension for Chrome and Edge</h1>

<p align="center">
  <b>Open the link, not another tab.</b><br>
  PeekPane is a free, open-source browser extension that previews any link<br>
  as a live website beside the page you are on.<br>
  Scroll it, click around in it, then move to the next one.
</p>

<p align="center">
  <img alt="Works in Chrome and Edge" src="https://img.shields.io/badge/works%20in-Chrome%20%7C%20Edge-0273b6?style=flat-square">
  <img alt="Manifest V3" src="https://img.shields.io/badge/manifest-V3-3a3a3a?style=flat-square">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-2e7d32?style=flat-square">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-3a3a3a?style=flat-square">
  <img alt="Status: early release" src="https://img.shields.io/badge/status-early%20release-d69e2e?style=flat-square">
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/peekpane-live-link-previe/apbnhjdifjciiifpigpglgobmlhaoefg"><b>Add to Chrome</b></a> ·
  <a href="#get-peekpane">Get PeekPane</a> ·
  <a href="#is-it-for-you">Is it for you?</a> ·
  <a href="#features">Features</a> ·
  <a href="#compared-with-other-extensions">Comparison</a> ·
  <a href="#light-and-fast">Speed</a> ·
  <a href="#privacy-and-safety">Privacy</a> ·
  <a href="#questions">Questions</a> ·
  <a href="#tip-a-coffee">Tip a coffee</a>
</p>

<p align="center">
  <img src="docs/demo.gif" width="100%" alt="Opening portfolios from a list, scrolling and clicking in them, comparing two side by side, then searching the list">
  <br>
  <sub>All people and websites in these pictures are invented.</sub>
</p>

## Highlights

<table>
  <tr><td nowrap>🌐 <b>The real website</b></td><td>Not a thumbnail or a summary. Scroll, click, play and type as you would in a tab.</td></tr>
  <tr><td nowrap>⏭️ <b>Made for long lists</b></td><td>Go to the next link with one key. Links you have viewed get a check mark.</td></tr>
  <tr><td nowrap>🪟 <b>Side by side</b></td><td>Pin a preview and open the next one beside it, up to three at once.</td></tr>
  <tr><td nowrap>🪶 <b>Light</b></td><td>Ten sites used 25 to 50 MB, and about 450 MB as tabs. <a href="#light-and-fast">How it was measured</a></td></tr>
  <tr><td nowrap>🔒 <b>Private</b></td><td>No account, ads or analytics. It is off on every site until you turn it on.</td></tr>
</table>

## Get PeekPane

| Where | Status |
| --- | --- |
| [**Chrome Web Store**](https://chromewebstore.google.com/detail/peekpane-live-link-previe/apbnhjdifjciiifpigpglgobmlhaoefg) | Available now, the easiest way |
| [GitHub release](https://github.com/supa019/peekpane/releases/latest) | Available now, for installing by hand |

After installing, open a website, click the PeekPane icon in the toolbar and turn on **Whole site** or **This page**.

<details>
<summary><b>Install by hand from the GitHub release</b></summary>

1. Download the PeekPane ZIP from the [latest release](https://github.com/supa019/peekpane/releases/latest) and unzip it into a folder you will keep.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose that folder.

</details>

You need Chrome, Edge or another Chromium browser, version 123 or later.

## Is it for you?

PeekPane started with one list: [developer-portfolios](https://github.com/emmabostian/developer-portfolios),
with more than 2,000 personal websites. Looking through it meant opening a tab, going back and losing your
place, again and again. PeekPane keeps the list on the left and the website on the right.

| Who | When it helps |
| --- | --- |
| **Developers and designers** | Browsing portfolios, "awesome" lists and galleries for ideas |
| **Recruiters and hiring teams** | Looking through many candidates' websites, with stars and notes |
| **Students and researchers** | Checking sources and references without leaving the article |
| **Shoppers and planners** | Comparing products, hotels or places side by side |
| **Writers and list owners** | Finding links that no longer work, and exporting a list |
| **Anyone with 40 open tabs** | Taking a quick look before deciding what deserves a tab |

**Look elsewhere if you**

- want AI summaries or a chat about the page. PeekPane shows the page itself
- mostly preview sites you must be logged in to. Many work, but some treat a preview as logged out
- use Firefox or Safari, or a phone

## Features

### Basic mode

Basic mode is on from the start and has what most people need.

| Action | How |
| --- | --- |
| Preview a link | Point at it and click the eye icon, or `Alt`+click the link |
| Next or previous link | `Alt+↓` / `Alt+↑`, or the arrows in the panel |
| Close | `Esc` or the X button |
| Resize | Drag the panel's left edge |

You can also open previews on hover, switch between desktop, fit and mobile layouts, and use a separate
window instead of the panel.

### Advanced mode

Switch to **Advanced** in the toolbar popup for more. Its code loads only while it is on.

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/side-by-side.png" width="100%" alt="PeekPane link previews of two websites side by side next to a list of links"><br>
      <sub><b>Compare:</b> pin one site and open the next beside it.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/link-list.png" width="100%" alt="PeekPane link list with search, viewed marks, stars and a note"><br>
      <sub><b>Link list:</b> search, filter, star and add notes.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/images/floating.png" width="100%" alt="Website preview in a dark floating window over the dimmed page"><br>
      <sub><b>Floating window:</b> move and resize it, in light or dark.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="docs/images/settings.png" width="100%" alt="PeekPane settings page with the ways to open a link preview"><br>
      <sub><b>Settings:</b> choose where it is on and how links open.</sub>
    </td>
  </tr>
</table>

**Work through a list** (press `Alt+K`)

- **Search and filter** by name, address or note, or show only links that are not viewed, starred, noted or broken
- **Stars and notes**, kept under **Saved links** in the toolbar popup
- **Check links** to find those that don't answer. It contacts each listed site, and only when you click it
- **Export** the list as CSV or Markdown
- **Auto-advance** through the list. It waits while your mouse is over the site
- **Quick launcher:** type an address to preview it, or words to search the web

**Open links your way**

- Hover with a key, press `Space`, press and hold, double-click, drag, or use the right-click menu
- A panel on either side, a floating window, a separate window, or the browser's split view (Chrome 155 or later)
- Your own shortcuts, hover delay, theme, and a dimmed or blurred page behind

**Tools for the open site**

- Reader mode, video focus, screenshot, translate, copy link and scrolling two sites together
- Back and forward buttons, and an image viewer with zoom
- Tracking tags such as `utm_source` removed from links

## Compared with other extensions

Other good link preview extensions exist, and one of them may suit you better. This is what each one's own
page says, read on **25 December 2026**. "–" means we did not find it mentioned there, not that it is missing.

| | PeekPane | [MaxFocus][mf] | [Open in Popup Window][op] | [Peek Pop][pp] | [PeekLink][pl] | [Previewer][pv] |
| --- | --- | --- | --- | --- | --- | --- |
| **Price** | Free | Limited free plan, paid Pro | Free, donations | No paid plan mentioned | No paid plan mentioned | Free, Pro US$2.99 once |
| **Source code** | Open, MIT | – | [Open][op-src] | [On GitHub][pp-src], MPL-2.0 | – | – |
| **Preview opens in** | Panel, floating or separate window | Popup, sidebar | Separate window | Separate window | Popup, sidebar | Small window |
| **Hover to open** | ✅ | ✅ | – | ✅ | – | ✅ |
| **Click, hold or drag to open** | ✅ | ✅ | ✅ | ✅ | ✅ Hold | – |
| **Several sites side by side** | ✅ Up to 3 | – | – | – | ✅ | – |
| **Next and previous link** | ✅ | – | – | – | – | – |
| **Search and filter a page's links** | ✅ | – | – | – | – | – |
| **Save links** | ✅ With notes | ✅ Favorites | – | – | – | ✅ |
| **Find broken links, export** | ✅ | – | – | – | – | – |
| **Reader mode** | ✅ | ✅ | – | – | – | 💲 Pro |
| **Translate** | ✅ Page | – | ✅ Selected text | – | – | 💲 Pro |
| **AI assistant** | ❌ | 💲 Pro | – | – | – | – |
| **Scam warnings** | ❌ | 💲 Pro | – | – | – | – |

<sub>💲 = in the paid version. PeekPane is not affiliated with these projects, and their names belong to their
owners. Is something wrong or out of date? Please open an issue and it will be corrected.</sub>

[mf]: https://chromewebstore.google.com/detail/bnacincmbaknlbegecpioobkfgejlojp
[op]: https://chromewebstore.google.com/detail/gmnkpkmmkhbgnljljcchnakehlkihhie
[pp]: https://chromewebstore.google.com/detail/fjllepdpgikphekgbinhpdkalliiejdh
[pl]: https://chromewebstore.google.com/detail/hdaniddaeomoofbnoagkncfofebaablc
[pv]: https://chromewebstore.google.com/detail/fhenboflkkeokgdnpcnmbakdhmkpaeke
[op-src]: https://github.com/emvaized/open-in-popup-window-extension
[pp-src]: https://github.com/u-Sir/peek-pop

## Light and fast

PeekPane loads one site at a time and unloads it when you move on. Pinned sites stay open.

| First ten sites of developer-portfolios | Extra memory |
| --- | --- |
| Opened as ten tabs, after 25 seconds | about 450 MB |
| Stepped through in PeekPane, 25 seconds after the last one | 25 to 50 MB |

The browser needs a few seconds to release a site you have left. Right after stepping quickly through all
ten, PeekPane used about as much as the tabs.

On a page with 2,000 links it added 5 to 8 ms of loading work when off or in Basic mode, and 20 to 50 ms in
Advanced mode.

*Measured in Chrome 159 on one Windows laptop. Your numbers will differ. `test/measure.mjs` repeats the
measurements.*

## Privacy and safety

- **Nothing is collected.** Settings, stars, notes and viewed marks stay in your browser.
- **Two features use an outside service, only when you choose them.** Translate sends the page's address to
  Google Translate. Web search sends your words to the search engine you picked.
- **It needs access to all sites** so it can work on any page and preview any link. It stays off until you
  turn it on.

> [!IMPORTANT]
> Don't enter passwords or payment details in the panel. Use **Window** or **Tab** instead.
> Many sites send a rule that forbids showing them inside another page. PeekPane removes it for the site you
> preview, in that tab and only while the preview is open, so the site has less protection than in a normal tab.

Read the [privacy policy](PRIVACY.md) and the [security notes](SECURITY.md) for the details.

## Questions

<details>
<summary><b>How do I preview a link without opening a new tab?</b></summary>

Turn PeekPane on for the site, point at a link and click the eye icon, or `Alt`+click the link. The website
opens in a panel beside the page. Press `Esc` to close it.
</details>

<details>
<summary><b>I installed it and nothing happens. Why?</b></summary>

PeekPane is off everywhere at first. Click its toolbar icon and turn on **Whole site** or **This page**, or
turn on **Every website** in the settings.
</details>

<details>
<summary><b>A site looks wrong or stays empty. What can I do?</b></summary>

Click **Window**. It opens the site in one reusable window as a normal page. Some sites detect that they are
in a panel, show a bot check or treat you as logged out. PDF files, and sites that only support `http` on an
`https` page, don't load in the panel either.
</details>

<details>
<summary><b>Do websites know that I previewed them?</b></summary>

Yes, just as if you had opened them in a tab. Previewing a link loads the site.
</details>

<details>
<summary><b>Does it work in Incognito?</b></summary>

Yes, if you allow it on the browser's extensions page. Links previewed there are not marked as viewed, but a
star or note you add there is saved.
</details>

<details>
<summary><b>Is there a paid version?</b></summary>

No. Every feature is free and the code is open.
</details>

## Status

Version 0.5.1 is an early release, tested in Chrome 159 and Edge 159 on Windows. Other systems and Chromium
browsers should work but have not been tested. Reports are welcome.

## Help and development

Found a problem or have an idea? Open an issue. The code is plain JavaScript with no build step:
[how PeekPane works](docs/ARCHITECTURE.md), [how to contribute](CONTRIBUTING.md) and the
[changelog](CHANGELOG.md).

## Tip a coffee

PeekPane is free and made with love. If you are enjoying it, you can
[tip a coffee on Ko-fi](https://ko-fi.com/supa019). It is voluntary and unlocks nothing.

## License

[MIT](LICENSE)
