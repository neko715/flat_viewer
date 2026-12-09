import {mountPlayer} from "./player.js";

const packHost = "https://test4.flat-view-test3-audio.pages.dev";
const params = new URLSearchParams(location.search);
const song = params.get("song") || "";
const rev = params.get("rev") || "";
const part = params.get("part");
const validRoute = /^[a-z0-9][a-z0-9-]{0,39}$/.test(song) && /^[0-9a-f]{8}$/.test(rev)
  && (part === null || /^p[1-9][0-9]?$/.test(part));
const packURL = validRoute ? new URL(`/s/${song}/${rev}/`, packHost) : null;
const content = document.getElementById("fv5-content");
const boot = document.getElementById("fv5-boot");
const bootText = document.getElementById("fv5-boot-text");
const actions = document.getElementById("fv5-boot-actions");
const fallback = document.getElementById("fv5-boot-original");
let mounted = false;
let loading = false;

function assetURL(path) {
  if (!packURL || typeof path !== "string" || !/^\.\/[a-z0-9-]+\.(svg|flac|json)$/.test(path))
    throw new Error("Unsupported pack asset");
  return new URL(path, packURL).href;
}

function parsePack(html) {
  // Only a JSON literal from the already-published rehearsal pack is used.
  // No scripts or markup from the response are executed.
  const prefix = '<script>"use strict";const embedded=';
  const start = html.indexOf(prefix);
  if (start < 0) throw new Error("Missing pack manifest");
  const from = start + prefix.length;
  // Find the end of one object while respecting escaped quotes inside strings.
  // This tolerates regenerated wrapper line endings without evaluating its JS.
  if (html[from] !== "{") throw new Error("Missing pack object");
  let depth = 0, quoted = false, escaped = false, end = -1;
  for (let i = from; i < Math.min(html.length, from + 900000); i++) {
    const c = html[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") depth++;
    else if (c === "}" && !--depth) { end = i + 1; break; }
  }
  if (end < 0) throw new Error("Invalid pack manifest");
  const pack = JSON.parse(html.slice(from, end));
  const m = pack?.manifest;
  if (!m || m.song !== song || typeof m.title !== "string" || m.title.length > 120
      || !Array.isArray(m.slots) || !m.slots.length || m.slots.length > 4500
      || !Array.isArray(m.stems) || !m.stems.length || m.stems.length > 30
      || ![44100,48000].includes(pack.sampleRate)
      || !(pack.segmentSeconds > 0 && pack.segmentSeconds <= 60))
    throw new Error("Unexpected pack structure");
  if (part && !m.stems.some(row => row.id === part)) throw new Error("Part is absent");
  pack.score = assetURL(pack.score);
  for (const stem of m.stems) {
    if (!/^p[1-9][0-9]?$/.test(stem.id) || !Object.hasOwn(pack.tracks, stem.id)
        || !Array.isArray(pack.tracks[stem.id]) || !pack.tracks[stem.id].length)
      throw new Error("Invalid stem");
    pack.tracks[stem.id] = pack.tracks[stem.id].map(assetURL);
    if (pack.partViews?.[stem.id]) pack.partViews[stem.id].file = assetURL(pack.partViews[stem.id].file);
  }
  return pack;
}

async function openScore() {
  if (loading || mounted) return;
  loading = true;
  actions.hidden = true;
  bootText.textContent = "譜面を読み込み中…";
  try {
    if (!packURL) throw new Error("Invalid test5 route");
    const response = await fetch(packURL, {
      credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", signal:AbortSignal.timeout(10000)
    });
    if (!response.ok || !response.headers.get("Content-Type")?.includes("text/html"))
      throw new Error("Pack unavailable");
    const html = await response.text();
    if (html.length > 1600000) throw new Error("Pack too large");
    const pack = parsePack(html);
    if (window.parent === window || params.get("catalog") === "1") document.body.dataset.dockSide = "none";
    document.title = pack.manifest.title + " | 楽譜プレーヤー";
    document.getElementById("score").alt = pack.manifest.title + "の楽譜";
    content.inert = false;
    content.removeAttribute("aria-hidden");
    boot.hidden = true;
    mountPlayer(pack, rev, assetURL);
    mounted = true;
    window.parent.postMessage({type:"flat-view-test5-ready"},location.origin);
  } catch {
    boot.hidden = false;
    content.inert = true;
    content.setAttribute("aria-hidden","true");
    bootText.textContent = packURL ? "譜面を読み込めませんでした。" : "曲またはパートが見つかりません。";
    actions.hidden = false;
    fallback.hidden = window.parent === window || params.get("catalog") === "1";
  } finally {
    loading = false;
  }
}
document.getElementById("fv5-boot-retry").onclick = openScore;
fallback.onclick=()=>window.parent.postMessage({type:"flat-view-test5-legacy"},location.origin);
openScore();
