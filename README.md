<div align="center">
  <img src="icons/icon.svg" width="72" alt="youtube-homepage logo" />
  <h1>youtube-homepage</h1>

  <p>
    <a href="https://addons.mozilla.org/en-US/firefox/addon/homepage-customizer-for-yt/"><img src="https://img.shields.io/badge/Firefox-Get%20the%20Add--on-FF7139?logo=firefoxbrowser&logoColor=white" alt="Get it on Firefox Add-ons" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
  </p>
</div>

A Firefox extension that puts your **Watch Later** (and any other playlists you choose) right at the top of the YouTube homepage.

I made this because I kept saving videos to Watch Later and never actually watching them—YouTube's homepage recommendations always got in the way. With this extension, your saved playlists show up in the first row(s) as soon as you open YouTube.

<p align="center">
  <img src="img/3.png" alt="Homepage Watch Later Shelf" width="95%" />
</p>

## Features

- **Custom playlist shelves on the homepage** – Display Watch Later, Liked Videos, or any other playlist at the top of `youtube.com`. You can auto-detect playlists from your account or paste a playlist URL/ID.
- **1-click remove** – Hover over a thumbnail and remove a video from the playlist in one click without opening dropdown menus.
- **Feed control** – Keep normal YouTube recommendations below your shelves, or switch to **Distraction-free mode** to hide recommendations completely. Also includes a toggle to hide Shorts on the homepage.
- **Layout & appearance tweaks** – Pick how many rows and videos per row to show, change the shelf background (subtle, seamless/transparent, solid dark, frosted glass, or custom color), and toggle channel avatars, view counts, or upload dates.
- **Sorting & quick filters** – Sort by default order, oldest first, in-progress first, or random. Includes duration filter chips (`< 10m`, `10-30m`, `30m+`), a "Surprise Me" random button, and a "Clean Watched" button.
- **Local caching** – Stores playlist items in `browser.storage.local` so your shelves render right away on page load instead of waiting on network requests every time.

## Settings Popup

<p align="center">
  <img src="img/1.png" alt="Popup Settings - Playlists and Feed Behavior" width="360" />
  &nbsp;&nbsp;
  <img src="img/2.png" alt="Popup Settings - Grid and Appearance" width="360" />
</p>

## Installation

### Firefox Add-ons (Recommended)

Install directly from Mozilla Add-ons: **[Homepage Customizer for YT – Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/homepage-customizer-for-yt/)**

Once installed, open [youtube.com](https://www.youtube.com) (make sure you're signed in) and click the extension icon in your toolbar to tweak your shelves and layout.

### Load from source (Development)

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Select `manifest.json` from this folder.
4. Open [youtube.com](https://www.youtube.com) (make sure you're signed in).

## License

GPL-3.0 – see [LICENSE](LICENSE).
