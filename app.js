"use strict";

const elements = {
  body: document.body,
  form: document.querySelector("#source-form"),
  source: document.querySelector("#source-url"),
  file: document.querySelector("#video-file"),
  stage: document.querySelector("#player-stage"),
  card: document.querySelector(".player-card"),
  empty: document.querySelector("#empty-state"),
  status: document.querySelector("#status"),
  embedToggle: document.querySelector("#embed-toggle"),
  embedPanel: document.querySelector("#embed-panel"),
  embedCode: document.querySelector("#embed-code"),
  copyEmbed: document.querySelector("#copy-embed"),
  brandName: document.querySelector("#brand-name"),
  logoUrl: document.querySelector("#brand-logo-url"),
  logo: document.querySelector("#brand-logo"),
  watermarkName: document.querySelector("#watermark-name"),
  accent: document.querySelector("#accent-color"),
  accentValue: document.querySelector("#accent-value"),
  corners: document.querySelector("#corner-style"),
  ratio: document.querySelector("#aspect-ratio"),
  preset: document.querySelector("#theme-preset"),
  controlChoices: document.querySelectorAll("[data-player-control]"),
  shareTheme: document.querySelector("#share-theme"),
  themeSharePanel: document.querySelector("#theme-share-panel"),
  themeShareUrl: document.querySelector("#theme-share-url"),
  copyTheme: document.querySelector("#copy-theme"),
  reset: document.querySelector("#reset-custom"),
  addToPlaylist: document.querySelector("#add-to-playlist"),
  playlist: document.querySelector("#playlist"),
  playlistItems: document.querySelector("#playlist-items"),
  playlistEmpty: document.querySelector("#playlist-empty"),
  playlistCount: document.querySelector("#playlist-count"),
  clearPlaylist: document.querySelector("#clear-playlist")
};

const playerControls = [
  "play", "progress", "current-time", "duration", "mute", "volume",
  "captions", "settings", "pip", "fullscreen"
];
const themes = {
  lime: { accent: "#c5f277", radius: "16px", ratio: "16 / 9" },
  ocean: { accent: "#55d6c2", radius: "8px", ratio: "16 / 9" },
  ember: { accent: "#ff9b70", radius: "8px", ratio: "21 / 9" },
  violet: { accent: "#c3a6ff", radius: "24px", ratio: "4 / 3" }
};
const defaults = {
  brand: "frameplay",
  logo: "",
  accent: "#c5f277",
  radius: "16px",
  ratio: "16 / 9",
  preset: "lime",
  controls: playerControls
};
const storageKey = "frameplay.customization.v1";
const playlistStorageKey = "frameplay.playlist.v1";
const allowedRadii = new Set(["0px", "8px", "16px", "24px"]);
const allowedRatios = new Set(["16 / 9", "4 / 3", "1 / 1", "21 / 9"]);
let settings = { ...defaults };
let playlist = [];
let player = null;
let generation = 0;
let localObjectUrl = null;
let currentUrl = null;

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.dataset.error = String(isError);
}

function classifySource(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Enter a complete video URL, including https://.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only HTTP and HTTPS video links are supported.");
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  let videoId;
  if (host === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0];
  } else if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    videoId = url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1];
  }
  if (videoId) {
    if (!/^[\w-]{11}$/.test(videoId)) throw new Error("That YouTube link does not contain a valid video ID.");
    return { type: "youtube", id: videoId, url: url.href };
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const match = url.pathname.match(/(?:video\/)?(\d+)/);
    if (!match) throw new Error("That Vimeo link does not contain a valid video ID.");
    return { type: "vimeo", id: match[1], url: url.href };
  }
  return { type: "file", url: url.href };
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function isValidLogoUrl(value) {
  if (!value) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function applySettings() {
  document.documentElement.style.setProperty("--accent", settings.accent);
  document.documentElement.style.setProperty("--player-radius", settings.radius);
  document.documentElement.style.setProperty("--player-ratio", settings.ratio);
  elements.brandName.value = settings.brand;
  elements.logoUrl.value = settings.logo;
  elements.accent.value = settings.accent;
  elements.accentValue.textContent = settings.accent.toUpperCase();
  elements.corners.value = settings.radius;
  elements.ratio.value = settings.ratio;
  elements.preset.value = settings.preset;
  elements.controlChoices.forEach((checkbox) => {
    checkbox.checked = settings.controls.includes(checkbox.dataset.playerControl);
  });
  playerControls.forEach((control) => {
    elements.stage.classList.toggle(`hide-${control}`, !settings.controls.includes(control));
  });
  elements.watermarkName.textContent = settings.brand;
  elements.watermarkName.parentElement.hidden = !settings.brand && !settings.logo;
  elements.logo.hidden = !settings.logo;
  if (settings.logo) elements.logo.src = settings.logo;
  else elements.logo.removeAttribute("src");
}

function saveSettings() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    setStatus("Customization is active, but your browser could not save it for next time.");
  }
}

function updateSettings(changes, persist = true) {
  settings = { ...settings, ...changes };
  applySettings();
  if (persist) saveSettings();
}

function readStoredSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
    const accent = typeof stored.accent === "string" && CSS.supports("color", stored.accent)
      ? stored.accent
      : defaults.accent;
    return {
      brand: typeof stored.brand === "string" ? stored.brand.slice(0, 40) : defaults.brand,
      logo: typeof stored.logo === "string" && isValidLogoUrl(stored.logo) ? stored.logo : defaults.logo,
      accent,
      radius: allowedRadii.has(stored.radius) ? stored.radius : defaults.radius,
      ratio: allowedRatios.has(stored.ratio) ? stored.ratio : defaults.ratio,
      preset: typeof stored.preset === "string" && (stored.preset === "custom" || Object.hasOwn(themes, stored.preset))
        ? stored.preset
        : defaults.preset,
      controls: validControls(stored.controls)
    };
  } catch {
    return { ...defaults };
  }
}

function readEmbedSettings(parameters) {
  const brand = parameters.get("brand");
  const logo = parameters.get("logo");
  const accent = parameters.get("accent");
  const radius = parameters.get("radius");
  const ratio = parameters.get("ratio");
  const preset = parameters.get("preset");
  const controls = parameters.get("controls")?.split(",").filter((control) => playerControls.includes(control));
  return {
    brand: brand === null ? settings.brand : brand.slice(0, 40),
    logo: logo !== null && isValidLogoUrl(logo) ? logo : (logo === null ? settings.logo : ""),
    accent: accent !== null && CSS.supports("color", accent) ? accent : settings.accent,
    radius: radius !== null && allowedRadii.has(radius) ? radius : settings.radius,
    ratio: ratio !== null && allowedRatios.has(ratio) ? ratio : settings.ratio,
    preset: preset !== null && (preset === "custom" || Object.hasOwn(themes, preset)) ? preset : settings.preset,
    controls: controls ?? settings.controls
  };
}

function validControls(value) {
  if (!Array.isArray(value)) return [...playerControls];
  return [...new Set(value.filter((control) => playerControls.includes(control)))];
}

function readPlaylist() {
  let stored;
  try {
    stored = JSON.parse(localStorage.getItem(playlistStorageKey) || "[]");
    if (!Array.isArray(stored)) throw new Error("Saved playlist data is not a list.");
  } catch {
    setStatus("The saved playlist could not be read. Clear this browser's saved playlist to start fresh.", true);
    return [];
  }
  const items = [];
  for (const item of stored) {
    if (!item || typeof item.url !== "string" || typeof item.title !== "string") {
      setStatus("An invalid saved playlist item was skipped.", true);
      continue;
    }
    try {
      if (classifySource(item.url).url !== item.url) {
        setStatus("An invalid saved playlist link was skipped.", true);
        continue;
      }
      items.push({ url: item.url, title: item.title.slice(0, 100) });
    } catch {
      setStatus("An unsupported saved playlist link was skipped.", true);
    }
  }
  return items;
}

function savePlaylist() {
  try {
    localStorage.setItem(playlistStorageKey, JSON.stringify(playlist));
  } catch {
    setStatus("The playlist could not be saved in this browser.", true);
  }
  renderPlaylist();
}

function renderPlaylist() {
  elements.playlistItems.replaceChildren();
  elements.playlistEmpty.hidden = playlist.length > 0;
  elements.clearPlaylist.hidden = playlist.length === 0;
  elements.playlistCount.textContent = playlist.length
    ? `${playlist.length} ${playlist.length === 1 ? "video" : "videos"} · plays in order`
    : "Saved links are private to this browser.";
  playlist.forEach((item, index) => {
    const row = document.createElement("li");
    row.className = "playlist-item";
    row.classList.toggle("is-current", currentUrl === item.url);
    const playButton = document.createElement("button");
    playButton.className = "playlist-play";
    playButton.type = "button";
    playButton.dataset.playUrl = item.url;
    playButton.setAttribute("aria-label", `Play ${item.title}`);
    playButton.textContent = item.title;
    const source = document.createElement("span");
    source.className = "playlist-source";
    source.textContent = new URL(item.url).hostname.replace(/^www\./, "");
    const up = document.createElement("button");
    up.type = "button";
    up.className = "playlist-action";
    up.dataset.move = "-1";
    up.dataset.index = String(index);
    up.disabled = index === 0;
    up.setAttribute("aria-label", `Move ${item.title} up`);
    up.textContent = "↑";
    const down = document.createElement("button");
    down.type = "button";
    down.className = "playlist-action";
    down.dataset.move = "1";
    down.dataset.index = String(index);
    down.disabled = index === playlist.length - 1;
    down.setAttribute("aria-label", `Move ${item.title} down`);
    down.textContent = "↓";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "playlist-action playlist-remove";
    remove.dataset.removeIndex = String(index);
    remove.setAttribute("aria-label", `Remove ${item.title}`);
    remove.textContent = "×";
    row.append(playButton, source, up, down, remove);
    elements.playlistItems.append(row);
  });
}

function addToPlaylist(raw) {
  try {
    const source = classifySource(raw);
    if (playlist.some((item) => item.url === source.url)) {
      setStatus("That link is already in your playlist.");
      return;
    }
    const url = new URL(source.url);
    const title = source.type === "youtube" ? `YouTube · ${source.id}`
      : source.type === "vimeo" ? `Vimeo · ${source.id}`
        : url.pathname.split("/").filter(Boolean).at(-1) || url.hostname;
    playlist.push({ url: source.url, title });
    savePlaylist();
    setStatus("Added to your playlist.");
  } catch (error) {
    setStatus(error.message || "That link could not be added.", true);
  }
}

function clearPlayer() {
  generation += 1;
  if (player) {
    player.destroy();
    player = null;
  }
  elements.card.classList.remove("is-loading", "has-source");
  elements.stage.replaceChildren(elements.empty, document.querySelector("#player-watermark"));
  elements.empty.hidden = false;
  elements.embedToggle.hidden = true;
  elements.embedPanel.hidden = true;
  elements.embedToggle.setAttribute("aria-expanded", "false");
  currentUrl = null;
  renderPlaylist();
  if (localObjectUrl) {
    URL.revokeObjectURL(localObjectUrl);
    localObjectUrl = null;
  }
}

function getPlyrOptions() {
  return {
    autoplay: false,
    muted: false,
    clickToPlay: true,
    hideControls: true,
    resetOnEnd: false,
    tooltips: { controls: true, seek: true },
    controls: [
      "play-large", "play", "progress", "current-time", "duration",
      "mute", "volume", "captions", "settings", "pip", "fullscreen"
    ],
    settings: ["captions", "speed"],
    speed: { selected: 1, options: [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] },
    captions: { active: false, language: "auto", update: true },
    youtube: { noCookie: true, rel: 0, modestbranding: 1, playsinline: 1 },
    vimeo: { byline: false, title: false, portrait: false, transparent: false }
  };
}

function markReady(sequence, source) {
  if (sequence !== generation) return;
  elements.card.classList.remove("is-loading");
  elements.card.classList.add("has-source");
  elements.empty.hidden = true;
  elements.embedToggle.hidden = Boolean(source.local);
  setStatus(source.local ? "Playing a local file. It stays on this device." : "Video ready. Make it yours.");
}

function attachPlayer(media, source, sequence) {
  if (!window.Plyr) throw new Error("The Plyr player library could not be loaded. Check your connection and reload.");
  elements.stage.replaceChildren(media, document.querySelector("#player-watermark"));
  elements.card.classList.add("has-source");
  elements.empty.hidden = true;
  player = new window.Plyr(media, getPlyrOptions());
  player.on("ready", () => markReady(sequence, source));
  player.on("error", () => {
    if (sequence !== generation) return;
    elements.card.classList.remove("is-loading");
    setStatus("The player could not load this video. Check the URL and source permissions.", true);
  });
  player.on("ended", () => {
    if (sequence === generation) playNextPlaylistItem();
  });
  if (source.type === "file") {
    player.once("loadedmetadata", () => {
      markReady(sequence, source);
      if (source.autoplay) player.play().catch(() => setStatus("The next video is ready. Press play to continue."));
    });
  } else if (source.autoplay) {
    player.once("ready", () => {
      if (sequence === generation) player.play().catch(() => setStatus("The next video is ready. Press play to continue."));
    });
  }
}

function playNextPlaylistItem() {
  const index = playlist.findIndex((item) => item.url === currentUrl);
  if (index < 0 || index >= playlist.length - 1) {
    setStatus(index < 0 ? "Video finished." : "Playlist finished.");
    return;
  }
  const next = playlist[index + 1];
  setStatus(`Playing next: ${next.title}`);
  loadSource(next.url, null, true);
}

async function loadSource(raw, localFile = null, autoplay = false) {
  clearPlayer();
  const sequence = generation;
  elements.card.classList.add("is-loading");
  try {
    let source;
    let media;
    if (localFile) {
      localObjectUrl = URL.createObjectURL(localFile);
      source = { type: "file", url: localObjectUrl, local: true };
      media = document.createElement("video");
      media.playsInline = true;
      media.preload = "metadata";
      media.src = localObjectUrl;
      setStatus(`Loading ${localFile.name}…`);
    } else {
      source = classifySource(raw);
      elements.source.value = source.url;
      currentUrl = source.url;
      renderPlaylist();
      if (source.type === "file") {
        media = document.createElement("video");
        media.playsInline = true;
        media.preload = "metadata";
        media.src = source.url;
      } else {
        media = document.createElement("div");
        media.dataset.plyrProvider = source.type;
        media.dataset.plyrEmbedId = source.id;
      }
      setStatus(`Loading ${source.type === "file" ? "video" : source.type}…`);
    }
    source.autoplay = autoplay;
    attachPlayer(media, source, sequence);
  } catch (error) {
    if (sequence !== generation) return;
    clearPlayer();
    setStatus(error.message || "Could not load this video.", true);
  }
}

function buildEmbedCode() {
  if (!player || !elements.source.value) return "";
  const source = classifySource(elements.source.value);
  const embedUrl = new URL(location.href);
  embedUrl.search = "";
  embedUrl.hash = "";
  embedUrl.searchParams.set("src", source.url);
  embedUrl.searchParams.set("embed", "1");
  embedUrl.searchParams.set("brand", settings.brand);
  if (settings.logo) embedUrl.searchParams.set("logo", settings.logo);
  embedUrl.searchParams.set("accent", settings.accent);
  embedUrl.searchParams.set("radius", settings.radius);
  embedUrl.searchParams.set("ratio", settings.ratio);
  embedUrl.searchParams.set("preset", settings.preset);
  embedUrl.searchParams.set("controls", settings.controls.join(","));
  const title = `${settings.brand || "Embedded"} video player`;
  return `<iframe src="${embedUrl.href}" title="${escapeHtml(title)}" style="width:100%;aspect-ratio:${settings.ratio.replaceAll(" ", "")};border:0;border-radius:${settings.radius}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
}

function buildThemeUrl() {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set("theme", "1");
  url.searchParams.set("brand", settings.brand);
  if (settings.logo) url.searchParams.set("logo", settings.logo);
  url.searchParams.set("accent", settings.accent);
  url.searchParams.set("radius", settings.radius);
  url.searchParams.set("ratio", settings.ratio);
  url.searchParams.set("preset", settings.preset);
  url.searchParams.set("controls", settings.controls.join(","));
  return url.href;
}

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!elements.source.value.trim()) {
    setStatus("Paste a video link to get started.", true);
    elements.source.focus();
    return;
  }
  loadSource(elements.source.value.trim());
});

elements.addToPlaylist.addEventListener("click", () => {
  const value = elements.source.value.trim();
  if (!value) {
    setStatus("Paste a video link to add it to your playlist.", true);
    elements.source.focus();
    return;
  }
  addToPlaylist(value);
});

elements.playlistItems.addEventListener("click", (event) => {
  const target = event.target.closest("button");
  if (!target) return;
  if (target.dataset.playUrl) {
    loadSource(target.dataset.playUrl);
    return;
  }
  if (target.dataset.removeIndex !== undefined) {
    playlist.splice(Number(target.dataset.removeIndex), 1);
    savePlaylist();
    return;
  }
  if (target.dataset.move !== undefined) {
    const index = Number(target.dataset.index);
    const destination = index + Number(target.dataset.move);
    if (destination < 0 || destination >= playlist.length) return;
    [playlist[index], playlist[destination]] = [playlist[destination], playlist[index]];
    savePlaylist();
  }
});

elements.clearPlaylist.addEventListener("click", () => {
  playlist = [];
  savePlaylist();
  setStatus("Playlist cleared.");
});

elements.file.addEventListener("change", () => {
  const [file] = elements.file.files;
  if (file) loadSource("", file);
  elements.file.value = "";
});

elements.brandName.addEventListener("input", () => {
  updateSettings({ brand: elements.brandName.value.trim().slice(0, 40) });
});
elements.logoUrl.addEventListener("change", () => {
  const value = elements.logoUrl.value.trim();
  if (!isValidLogoUrl(value)) {
    elements.logoUrl.setCustomValidity("Use a complete HTTPS image URL.");
    elements.logoUrl.reportValidity();
    return;
  }
  elements.logoUrl.setCustomValidity("");
  updateSettings({ logo: value });
});
elements.logo.addEventListener("error", () => {
  elements.logo.hidden = true;
  setStatus("The logo image could not be loaded. Check the HTTPS image URL.", true);
});
elements.accent.addEventListener("input", () => updateSettings({ accent: elements.accent.value, preset: "custom" }));
elements.corners.addEventListener("change", () => updateSettings({ radius: elements.corners.value, preset: "custom" }));
elements.ratio.addEventListener("change", () => updateSettings({ ratio: elements.ratio.value, preset: "custom" }));
elements.preset.addEventListener("change", () => {
  const preset = elements.preset.value;
  updateSettings(preset === "custom" ? { preset } : { ...themes[preset], preset });
});
elements.controlChoices.forEach((checkbox) => {
  checkbox.addEventListener("change", () => {
    const controls = new Set(settings.controls);
    if (checkbox.checked) controls.add(checkbox.dataset.playerControl);
    else controls.delete(checkbox.dataset.playerControl);
    updateSettings({ controls: [...controls] });
  });
});
elements.shareTheme.addEventListener("click", () => {
  elements.themeShareUrl.value = buildThemeUrl();
  elements.themeSharePanel.hidden = false;
  elements.themeShareUrl.focus();
  elements.themeShareUrl.select();
  setStatus("Theme link ready to copy.");
});
elements.copyTheme.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(elements.themeShareUrl.value);
    elements.copyTheme.textContent = "Copied!";
    window.setTimeout(() => { elements.copyTheme.textContent = "Copy"; }, 1600);
    setStatus("Theme link copied.");
  } catch {
    elements.themeShareUrl.focus();
    elements.themeShareUrl.select();
    setStatus("Clipboard access was denied. The selected theme link is ready to copy.", true);
  }
});
elements.reset.addEventListener("click", () => updateSettings({ ...defaults }));
elements.embedToggle.addEventListener("click", () => {
  const expanded = elements.embedToggle.getAttribute("aria-expanded") === "true";
  elements.embedToggle.setAttribute("aria-expanded", String(!expanded));
  elements.embedPanel.hidden = expanded;
  if (!expanded) {
    try {
      elements.embedCode.value = buildEmbedCode();
      elements.embedToggle.textContent = "Hide embed code ↑";
    } catch (error) {
      setStatus(error.message, true);
    }
  } else {
    elements.embedToggle.innerHTML = 'Get embed code <span aria-hidden="true">↓</span>';
  }
});
elements.copyEmbed.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(elements.embedCode.value);
    elements.copyEmbed.textContent = "Copied!";
    window.setTimeout(() => { elements.copyEmbed.textContent = "Copy code"; }, 1600);
  } catch {
    elements.embedCode.select();
    setStatus("Clipboard access was denied. Select and copy the code instead.", true);
  }
});

settings = readStoredSettings();
applySettings();
playlist = readPlaylist();
renderPlaylist();

const embedParameters = new URLSearchParams(location.search);
if (embedParameters.has("accent") || embedParameters.has("theme")) {
  settings = readEmbedSettings(embedParameters);
  settings.controls = validControls(settings.controls);
  applySettings();
}
if (embedParameters.get("embed") === "1") {
  document.documentElement.classList.add("embed-mode");
  elements.body.classList.add("embed-mode");
  const source = embedParameters.get("src");
  if (source) loadSource(source);
  else setStatus("No video source was provided.", true);
}
