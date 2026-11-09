# youtube-homepage

Firefox extension to customize the YouTube homepage and put your **Watch Later** (and any other playlists) at the top of the feed.

I built this because I kept saving videos to Watch Later and never actually watching them due to the homepage algorithm. This puts your saved playlists in the first rows on `youtube.com` so you see them first.

## What it does

- **Multiple playlist shelves**: Show Watch Later, Liked Videos, or any of your other playlists as separate shelves on the homepage. Auto-detects your playlists or lets you paste any playlist URL/ID.
- **1-click remove** button on thumbnails to quickly clear videos from your playlist without opening menus.
- **Surprise Me** button on each shelf to pick and play a random video matching your current filter.
- **Distraction-free mode** option to hide standard homepage recommendations completely, plus an option to hide YouTube Shorts.
- **Grid & card customization**:
  - Choose 2–6 videos per row (and optionally apply the same column count to the main YouTube homepage grid).
  - Toggle channel avatar/logo, view counts, and upload dates on both your shelves and the homepage feed.
  - Customize the shelf background (Default, Transparent/Seamless, Solid Dark, Frosted Glass, or a custom color + opacity).
- Sort shelves by playlist order, oldest first, in-progress first, or random shuffle.
- Quick filter chips by video length (`< 10m`, `10-30m`, `30m+`) and a button to clean up already watched videos.
- Caches playlist data locally in `browser.storage.local` so shelves load right away without waiting on a network request every time.

## Running locally in Firefox

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on...**
3. Pick `manifest.json` from this repo.
4. Go to [youtube.com](https://www.youtube.com) (make sure you're logged in).

Click the extension icon in the toolbar to manage your shelves, grid layout, and appearance.

## License

GPL-3.0 (see [LICENSE](LICENSE))
