# youtube-homepage

Firefox extension to customize the YouTube homepage and put your **Watch Later** playlist at the top of the feed.

I built this because I kept saving videos to Watch Later and never actually watching them due to the homepage algorithm. This puts your saved videos in the first couple of rows on `youtube.com` so you see them first.

## What it does

- Injects a Watch Later shelf at the top of the YouTube homepage (configurable by row count or video count).
- **1-click remove** button on thumbnails to quickly clear videos from Watch Later without opening menus.
- **Distraction-free mode** option to hide standard homepage recommendations completely.
- Option to hide YouTube Shorts from the homepage feed.
- Sort by playlist order, oldest first, in-progress first, or random shuffle.
- Quick filter chips by video length (`< 10m`, `10-30m`, `30m+`) and a button to clean up already watched videos.
- Caches playlist data locally in `browser.storage.local` so the shelf loads right away without waiting on a network request every time.

## Running locally in Firefox

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Pick `manifest.json` from this repo.
4. Go to [youtube.com](https://www.youtube.com) (make sure you're logged in).

Click the extension icon in the toolbar to change row count, sort order, or toggle distraction-free mode.

## License

GPL-3.0 (see [LICENSE](LICENSE))
