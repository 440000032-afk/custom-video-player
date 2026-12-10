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
  reset: document.querySelector("#reset-custom")
};

const defaults = {
  brand: "frameplay",
  logo: "",
  accent: "#c5f277",
  radius: "16px",
  ratio: "16 / 9"
};
const storageKey = "frameplay.customization.v1";
const allowedRadii = new Set(["0px", "8px", "16px", "24px"]);
const allowedRatios = new Set(["16 / 9", "4 / 3", "1 / 1", "21 / 9"]);
let settings = { ...defaults };
let player = null;
let generation = 0;
let localObjectUrl = null;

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
  elements.watermarkName.textContent = settings.brand || defaults.brand;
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
      ratio: allowedRatios.has(stored.ratio) ? stored.ratio : defaults.ratio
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
  return {
    brand: brand === null ? settings.brand : brand.slice(0, 40),
    logo: logo !== null && isValidLogoUrl(logo) ? logo : (logo === null ? settings.logo : ""),
    accent: accent !== null && CSS.supports("color", accent) ? accent : settings.accent,
    radius: radius !== null && allowedRadii.has(radius) ? radius : settings.radius,
    ratio: ratio !== null && allowedRatios.has(ratio) ? ratio : settings.ratio
  };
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
  if (source.type === "file") {
    player.once("loadedmetadata", () => markReady(sequence, source));
  }
}

async function loadSource(raw, localFile = null) {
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
  const title = `${settings.brand || "Embedded"} video player`;
  return `<iframe src="${embedUrl.href}" title="${escapeHtml(title)}" style="width:100%;aspect-ratio:${settings.ratio.replaceAll(" ", "")};border:0;border-radius:${settings.radius}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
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
elements.accent.addEventListener("input", () => updateSettings({ accent: elements.accent.value }));
elements.corners.addEventListener("change", () => updateSettings({ radius: elements.corners.value }));
elements.ratio.addEventListener("change", () => updateSettings({ ratio: elements.ratio.value }));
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

const embedParameters = new URLSearchParams(location.search);
if (embedParameters.get("embed") === "1") {
  elements.body.classList.add("embed-mode");
  settings = readEmbedSettings(embedParameters);
  applySettings();
  const source = embedParameters.get("src");
  if (source) loadSource(source);
  else setStatus("No video source was provided.", true);
}
