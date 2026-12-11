# Frameplay

A lightweight, responsive video player with custom controls and shareable iframe embeds. It uses plain HTML, CSS, and JavaScript; no build step or package install is required.

Playback is powered by [Plyr](https://github.com/sampotts/plyr) (MIT), an open-source HTML5, YouTube, and Vimeo player. Its pinned 3.7.8 assets are loaded from jsDelivr. Player branding and appearance can be customized in the **Customize your player** panel; the settings are saved in this browser and included in generated embed codes.

The playlist stores remote video links locally in your browser. Add links, reorder or remove them, and playback advances through the queue when a video ends. Local file selections cannot be persisted in the playlist.

## Run locally

Serve this directory over HTTP (the YouTube and Vimeo player APIs expect a web page):

```sh
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000), then paste a video URL or choose a local video file.

## Supported sources

- Direct MP4 and WebM URLs
- YouTube video links
- Vimeo video links
- Local video files for private, in-browser preview

The player provides play/pause, seeking, volume, fullscreen, and playback speed controls. Captions are enabled when the source exposes a caption track. Provider features, video privacy settings, and domain embedding restrictions may limit which controls work.

The appearance controls include an optional player name and HTTPS logo, accent color, corner style, video aspect ratio, and a set of theme presets. Embed codes preserve these settings, including which playback controls are visible. Embed backgrounds are transparent so the host page shows through around the video.

Use **Share this theme** to copy a link with the current appearance and control visibility. Opening the link applies the theme in that browser; loading a video is still a separate step.

## Embed a video

1. Load a publicly accessible direct video URL, YouTube video, or Vimeo video.
2. Select **Get embed code** and copy the iframe snippet.
3. Deploy this project to GitHub Pages or another public HTTPS URL before using the snippet on another site.

The generated embed uses the current page URL with `?src=<video-url>&embed=1`. The source video must allow playback from the page where the player is hosted. Local files cannot be shared as embeds because their browser-only file URLs are not available to other visitors.

## Deploy to GitHub Pages

In **Settings → Pages**, select **GitHub Actions** as the build and deployment source. Once selected, the workflow deploys the site on every push to `main`; the site URL appears in the Pages settings and workflow run.

GitHub Pages for a private repository requires an eligible GitHub plan. The repository remains private; do not change its visibility just to enable Pages.

## Notes

- A remote MP4/WebM host must permit browser playback (including any required CORS or cross-origin policy).
- YouTube/Vimeo videos must be public or otherwise playable by the viewer, and the owner must allow embedding.
- Caption controls only activate when a source exposes caption tracks.
- This project does not upload or store video files.
