const metrics = require("./metrics");
// Recently used Discord avatars, so wickets, awards and profiles don't download the same picture again.
// Keyed by the full URL, which includes the size and changes when somebody updates their avatar.
const config = require("../config");

const cache = new Map();    // url -> { data, until }, least recently used first. data is null after a failure.
const loading = new Map();  // url -> download shared by everyone waiting for it
let bytes = 0;

function drop(url) {
    bytes -= cache.get(url)?.data?.length || 0;
    cache.delete(url);
}
function keep(url, data) {
    drop(url);
    cache.set(url, { data, until: Date.now() + (data ? config.AVATAR_CACHE_MS : config.AVATAR_RETRY_MS) });
    bytes += data?.length || 0;
    while (cache.size > config.AVATAR_CACHE_MAX || bytes > config.AVATAR_CACHE_BYTES) drop(cache.keys().next().value);
}

const isImage = data => /^(\x89PNG|\xff\xd8\xff|GIF8|RIFF....WEBP)/s.test(data.toString("latin1", 0, 12));

async function download(url) {
    let data = null;
    try {
        const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000) });
        if (response.ok) data = Buffer.from(await response.arrayBuffer());
        if (data && !isImage(data)) data = null;
    } catch { /* The cards have their own fallback. */ }
    if (!data) metrics.error("Avatar unavailable");
    keep(url, data);
    return data;
}

/** The picture, or null if it isn't ready within `timeout`. A slow download still finishes for next time. */
async function get(url, timeout) {
    try { if (new URL(url).origin !== "https://cdn.discordapp.com") return null; }
    catch { return null; }
    const hit = cache.get(url);
    if (hit && hit.until > Date.now()) {
        metrics.count("avatarHits");
        cache.delete(url);
        cache.set(url, hit);
        return hit.data;
    }
    if (hit) drop(url);
    metrics.count(loading.has(url) ? "avatarShared" : "avatarMisses");
    if (!loading.has(url)) loading.set(url, download(url).finally(() => loading.delete(url)));
    let timer;
    const late = new Promise(resolve => { timer = setTimeout(resolve, timeout, null); });
    try { return await Promise.race([loading.get(url), late]); }
    finally { clearTimeout(timer); }
}

function clear() { cache.clear(); bytes = 0; }

module.exports = { get, clear, status() {
    for(const [url,entry] of cache) if(entry.until<=Date.now()) drop(url);
    return {size: cache.size,bytes};
} };
