"use strict";

const elements = {
  body: document.body,
  form: document.querySelector("#source-form"),
  source: document.querySelector("#source-url"),
  file: document.querySelector("#video-file"),
  stage: document.querySelector("#player-stage"),
  empty: document.querySelector("#empty-state"),
  status: document.querySelector("#status"),
  play: document.querySelector("#play-pause"),
  mute: document.querySelector("#mute"),
  seek: document.querySelector("#seek"),
  volume: document.querySelector("#volume"),
  current: document.querySelector("#current-time"),
  duration: document.querySelector("#duration"),
  speed: document.querySelector("#speed"),
  captions: document.querySelector("#captions"),
  fullscreen: document.querySelector("#fullscreen"),
  embedToggle: document.querySelector("#embed-toggle"),
  embedPanel: document.querySelector("#embed-panel"),
  embedCode: document.querySelector("#embed-code"),
  copyEmbed: document.querySelector("#copy-embed")
};

const controls = [elements.play, elements.mute, elements.seek, elements.volume, elements.speed, elements.captions, elements.fullscreen];
let activePlayer = null;
let generation = 0;
let localObjectUrl = null;
let youtubeApiPromise = null;
let vimeoApiPromise = null;
let syncTimer = null;

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.dataset.error = String(isError);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const minutes = Math.floor(whole / 60);
  const remainder = String(whole % 60).padStart(2, "0");
  if (minutes >= 60) {
    return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${remainder}`;
  }
  return `${minutes}:${remainder}`;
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

function setControlsEnabled(enabled) {
  for (const control of controls) control.disabled = !enabled;
  elements.captions.disabled = !enabled || !activePlayer?.captionsAvailable;
}

function clearPlayer() {
  generation += 1;
  clearInterval(syncTimer);
  syncTimer = null;
  if (activePlayer?.destroy) activePlayer.destroy();
  activePlayer = null;
  document.querySelector(".player-card").classList.remove("is-loading");
  setControlsEnabled(false);
  elements.stage.replaceChildren(elements.empty);
  elements.empty.hidden = false;
  elements.embedToggle.hidden = true;
  elements.embedPanel.hidden = true;
  elements.embedToggle.setAttribute("aria-expanded", "false");
  elements.current.textContent = "0:00";
  elements.duration.textContent = "0:00";
  elements.seek.value = "0";
  elements.seek.max = "1000";
  elements.play.setAttribute("aria-label", "Play");
  elements.play.firstElementChild.textContent = "▶";
  elements.captions.setAttribute("aria-pressed", "false");
  elements.volume.value = "1";
  elements.mute.setAttribute("aria-label", "Mute");
  elements.speed.value = "1";
  if (localObjectUrl) {
    URL.revokeObjectURL(localObjectUrl);
    localObjectUrl = null;
  }
}

function updateControls() {
  if (!activePlayer) return;
  const duration = activePlayer.getDuration();
  const currentTime = activePlayer.getCurrentTime();
  const volume = activePlayer.getVolume();
  const playing = activePlayer.isPlaying();
  if (Number.isFinite(duration) && duration > 0) {
    elements.duration.textContent = formatTime(duration);
    elements.seek.max = String(Math.round(duration * 10));
    elements.seek.value = String(Math.round(Math.min(currentTime, duration) * 10));
  } else {
    elements.duration.textContent = "0:00";
    elements.seek.value = "0";
  }
  elements.current.textContent = formatTime(currentTime);
  elements.play.setAttribute("aria-label", playing ? "Pause" : "Play");
  elements.play.firstElementChild.textContent = playing ? "Ⅱ" : "▶";
  elements.volume.value = String(Number.isFinite(volume) ? volume : 1);
  elements.mute.setAttribute("aria-label", volume <= 0 ? "Unmute" : "Mute");
  if (activePlayer.getPlaybackRate) elements.speed.value = String(activePlayer.getPlaybackRate());
}

function beginSync() {
  clearInterval(syncTimer);
  updateControls();
  syncTimer = window.setInterval(updateControls, 500);
}

function bindDirectVideo(source, sequence) {
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "metadata";
  video.setAttribute("aria-label", "Video content");
  video.src = source.url;
  elements.stage.replaceChildren(video);
  elements.empty.hidden = true;

  const getTextTracks = () => Array.from(video.textTracks || []);
  const player = {
    captionsAvailable: getTextTracks().length > 0,
    play: () => video.play(),
    pause: () => video.pause(),
    seek: (time) => { video.currentTime = time; },
    getCurrentTime: () => video.currentTime || 0,
    getDuration: () => video.duration,
    getVolume: () => video.muted ? 0 : video.volume,
    isPlaying: () => !video.paused && !video.ended,
    setVolume: (volume) => { video.muted = false; video.volume = volume; },
    setRate: (rate) => { video.playbackRate = rate; },
    getPlaybackRate: () => video.playbackRate,
    toggleCaptions: () => {
      const tracks = getTextTracks();
      const showing = tracks.find((track) => track.mode === "showing");
      if (showing) showing.mode = "disabled";
      else if (tracks[0]) tracks[0].mode = "showing";
      player.captionsOn = !showing;
      elements.captions.setAttribute("aria-pressed", String(player.captionsOn));
    },
    destroy: () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
  };
  activePlayer = player;
  video.addEventListener("loadedmetadata", () => {
    if (sequence !== generation) return;
    document.querySelector(".player-card").classList.remove("is-loading");
    player.captionsAvailable = getTextTracks().length > 0;
    setControlsEnabled(true);
    beginSync();
    elements.embedToggle.hidden = Boolean(source.local);
    setStatus(source.local ? "Playing a local file. It stays on this device." : "Video ready. Make it yours.");
  });
  video.addEventListener("durationchange", updateControls);
  video.addEventListener("timeupdate", updateControls);
  video.addEventListener("play", updateControls);
  video.addEventListener("pause", updateControls);
  video.addEventListener("error", () => {
    if (sequence === generation) {
      document.querySelector(".player-card").classList.remove("is-loading");
      setStatus("The video could not be loaded. Check the URL and that the file is publicly accessible.", true);
    }
  });
  video.load();
}

function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;
  youtubeApiPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousCallback === "function") previousCallback();
      resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => reject(new Error("Could not load the YouTube player."));
    document.head.append(script);
  });
  return youtubeApiPromise;
}

async function bindYouTube(source, sequence) {
  setStatus("Loading YouTube player…");
  const YT = await loadYouTubeApi();
  if (sequence !== generation) return;
  const mount = document.createElement("div");
  mount.className = "provider-frame";
  mount.id = `youtube-player-${sequence}`;
  elements.stage.replaceChildren(mount);
  elements.empty.hidden = true;

  const player = new YT.Player(mount.id, {
    videoId: source.id,
    playerVars: { autoplay: 0, controls: 0, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin },
    events: {
      onReady: (event) => {
        if (sequence !== generation) return;
        document.querySelector(".player-card").classList.remove("is-loading");
        const yt = event.target;
        activePlayer = {
          captionsAvailable: typeof yt.loadModule === "function",
          play: () => yt.playVideo(),
          pause: () => yt.pauseVideo(),
          seek: (time) => yt.seekTo(time, true),
          getCurrentTime: () => yt.getCurrentTime(),
          getDuration: () => yt.getDuration(),
          getVolume: () => yt.getVolume() / 100,
          isPlaying: () => yt.getPlayerState() === YT.PlayerState.PLAYING,
          setVolume: (volume) => yt.setVolume(Math.round(volume * 100)),
          setRate: (rate) => yt.setPlaybackRate(rate),
          getPlaybackRate: () => yt.getPlaybackRate(),
          toggleCaptions: () => {
            activePlayer.captionsOn = !activePlayer.captionsOn;
            if (activePlayer.captionsOn) yt.loadModule("captions");
            else yt.unloadModule("captions");
            elements.captions.setAttribute("aria-pressed", String(activePlayer.captionsOn));
          },
          destroy: () => yt.destroy()
        };
        setControlsEnabled(true);
        beginSync();
        elements.embedToggle.hidden = false;
        setStatus("YouTube video ready.");
      },
      onStateChange: () => { if (sequence === generation) updateControls(); },
      onError: () => {
        if (sequence === generation) {
          document.querySelector(".player-card").classList.remove("is-loading");
          setStatus("YouTube could not play this video. It may be private or embedding may be disabled.", true);
        }
      }
    }
  });
  activePlayer = { destroy: () => player.destroy() };
}

function loadVimeoApi() {
  if (window.Vimeo?.Player) return Promise.resolve(window.Vimeo);
  if (vimeoApiPromise) return vimeoApiPromise;
  vimeoApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://player.vimeo.com/api/player.js";
    script.onload = () => resolve(window.Vimeo);
    script.onerror = () => reject(new Error("Could not load the Vimeo player."));
    document.head.append(script);
  });
  return vimeoApiPromise;
}

async function bindVimeo(source, sequence) {
  setStatus("Loading Vimeo player…");
  const Vimeo = await loadVimeoApi();
  if (sequence !== generation) return;
  const iframe = document.createElement("iframe");
  iframe.className = "provider-frame";
  iframe.title = "Vimeo video player";
  iframe.allow = "autoplay; fullscreen; picture-in-picture";
  iframe.allowFullscreen = true;
  iframe.src = `https://player.vimeo.com/video/${encodeURIComponent(source.id)}?api=1&controls=0&title=0&byline=0&portrait=0`;
  elements.stage.replaceChildren(iframe);
  elements.empty.hidden = true;
  const vimeo = new Vimeo.Player(iframe);
  const state = { time: 0, duration: 0, volume: 1, playing: false, rate: 1, captionsAvailable: false, captionsOn: false };
  activePlayer = {
    captionsAvailable: false,
    play: () => vimeo.play(),
    pause: () => vimeo.pause(),
    seek: (time) => vimeo.setCurrentTime(time),
    getCurrentTime: () => state.time,
    getDuration: () => state.duration,
    getVolume: () => state.volume,
    isPlaying: () => state.playing,
    setVolume: (volume) => vimeo.setVolume(volume),
    setRate: (rate) => vimeo.setPlaybackRate(rate),
    getPlaybackRate: () => state.rate,
    toggleCaptions: async () => {
      try {
        if (state.captionsOn) {
          await vimeo.disableTextTrack();
          state.captionsOn = false;
        } else {
          const tracks = await vimeo.getTextTracks();
          if (!tracks.length) throw new Error("No caption tracks are available for this video.");
          await vimeo.enableTextTrack(tracks[0].language, tracks[0].kind);
          state.captionsOn = true;
        }
        elements.captions.setAttribute("aria-pressed", String(state.captionsOn));
      } catch (error) {
        setStatus(error.message || "Captions are unavailable for this Vimeo video.", true);
      }
    },
    destroy: () => vimeo.destroy()
  };
  vimeo.on("loaded", async (data) => {
    if (sequence !== generation) return;
    document.querySelector(".player-card").classList.remove("is-loading");
    state.duration = data.duration || 0;
    try {
      state.captionsAvailable = (await vimeo.getTextTracks()).length > 0;
    } catch {
      state.captionsAvailable = false;
    }
    if (sequence !== generation) return;
    activePlayer.captionsAvailable = state.captionsAvailable;
    setControlsEnabled(true);
    beginSync();
    elements.embedToggle.hidden = false;
    setStatus("Vimeo video ready.");
  });
  vimeo.on("timeupdate", (data) => { state.time = data.seconds; state.duration = data.duration; updateControls(); });
  vimeo.on("play", () => { state.playing = true; updateControls(); });
  vimeo.on("pause", () => { state.playing = false; updateControls(); });
  vimeo.on("volumechange", (data) => { state.volume = data.volume; updateControls(); });
  vimeo.on("playbackratechange", (data) => { state.rate = data.playbackRate; updateControls(); });
  vimeo.on("error", () => {
    if (sequence === generation) {
      document.querySelector(".player-card").classList.remove("is-loading");
      setStatus("Vimeo could not play this video. It may be private or embedding may be disabled.", true);
    }
  });
}

async function loadSource(raw, localFile = null) {
  clearPlayer();
  document.querySelector(".player-card").classList.add("is-loading");
  const sequence = generation;
  try {
    let source;
    if (localFile) {
      localObjectUrl = URL.createObjectURL(localFile);
      source = { type: "file", url: localObjectUrl, local: true };
      setStatus(`Loading ${localFile.name}…`);
    } else {
      source = classifySource(raw);
      elements.source.value = source.url;
      setStatus("Loading video…");
    }
    if (source.type === "youtube") await bindYouTube(source, sequence);
    else if (source.type === "vimeo") await bindVimeo(source, sequence);
    else bindDirectVideo(source, sequence);
  } catch (error) {
    if (sequence !== generation) return;
    clearPlayer();
    setStatus(error.message || "Could not load this video.", true);
  }
}

function buildEmbedCode() {
  if (!activePlayer || !elements.source.value) return "";
  const source = classifySource(elements.source.value);
  if (source.type === "file") return "";
  const embedUrl = new URL(location.href);
  embedUrl.search = "";
  embedUrl.hash = "";
  embedUrl.searchParams.set("src", source.url);
  embedUrl.searchParams.set("embed", "1");
  return `<iframe src="${embedUrl.href}" title="Embedded video player" width="640" height="360" frameborder="0" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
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

elements.play.addEventListener("click", async () => {
  if (!activePlayer) return;
  try {
    if (activePlayer.isPlaying()) await activePlayer.pause();
    else await activePlayer.play();
  } catch (error) {
    setStatus(error.message || "Playback could not start.", true);
  }
  updateControls();
});
elements.mute.addEventListener("click", async () => {
  if (!activePlayer) return;
  try {
    await activePlayer.setVolume(activePlayer.getVolume() > 0 ? 0 : Number(elements.volume.value) || 1);
    updateControls();
  } catch (error) {
    setStatus(error.message || "Volume could not be changed.", true);
  }
});
elements.seek.addEventListener("input", () => {
  if (activePlayer) activePlayer.seek(Number(elements.seek.value) / 10);
});
elements.volume.addEventListener("input", async () => {
  if (!activePlayer) return;
  try {
    await activePlayer.setVolume(Number(elements.volume.value));
    updateControls();
  } catch (error) {
    setStatus(error.message || "Volume could not be changed.", true);
  }
});
elements.speed.addEventListener("change", async () => {
  if (!activePlayer?.setRate) return;
  try {
    await activePlayer.setRate(Number(elements.speed.value));
  } catch (error) {
    setStatus(error.message || "This source does not support playback speed changes.", true);
    elements.speed.value = String(activePlayer.getPlaybackRate?.() || 1);
  }
});
elements.captions.addEventListener("click", async () => {
  try {
    await activePlayer?.toggleCaptions?.();
  } catch (error) {
    setStatus(error.message || "Captions could not be changed.", true);
  }
});
elements.fullscreen.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await elements.stage.requestFullscreen();
  } catch (error) {
    setStatus(error.message || "Fullscreen is unavailable.", true);
  }
});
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

const embedParameters = new URLSearchParams(location.search);
if (embedParameters.get("embed") === "1") {
  elements.body.classList.add("embed-mode");
  const source = embedParameters.get("src");
  if (source) loadSource(source);
  else setStatus("No video source was provided.", true);
}
