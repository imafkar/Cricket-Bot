const { Worker } = require("node:worker_threads");
const { availableParallelism } = require("node:os");
const render = require("./render");
const metrics = require("./metrics");

const workers = new Set(), restarts = new Set();
const { createHash } = require("node:crypto");
const { serialize } = require("node:v8");
const config = require("../config");
const { PriorityQueue,LIVE,EVENT,FINISH,REQUEST,BROWSE } = require("./priority");
const queue = new PriorityQueue();
const priorityOf = { liveImage:LIVE, wicketImage:EVENT, inningsImage:FINISH, bowlingImage:FINISH,
    resultImage:FINISH, potmImage:FINISH, lobbyImage:REQUEST, statsImage:BROWSE, profileImage:BROWSE, leaderboardImage:BROWSE };
const reusable = new Set(["inningsImage","bowlingImage","resultImage","statsImage","profileImage","leaderboardImage"]);
const saved = new Map(), inFlight = new Map();
let bytes = 0;
function retain(key, data) {
    if (!data || data.length > config.IMAGE_CACHE_BYTES) return;
    saved.set(key,data);
    bytes += data.length;
    while (saved.size > config.IMAGE_CACHE_MAX || bytes > config.IMAGE_CACHE_BYTES) {
        const first = saved.keys().next().value;
        bytes -= saved.get(first).length;
        saved.delete(first);
    }
}
let cache = new WeakMap();
let enabled = false, failures = 0;
// Room for 200 matches ending together: two innings cards, two result cards and any last wicket or over.
const maxPending = 1536, maxBrowse = 256;
const defaultCount = Math.max(1, Math.min(6, availableParallelism() - 1));

const ready = () => [...workers].filter(slot => slot.ready).length;
function dispatch() {
    for (const slot of workers) {
        if (!queue.length) break;
        if (!slot.ready || slot.job) continue;
        // Under a wave of results, spend fifteen of sixteen turns on priority
        // work. Keep dispatching older profile requests throughout.
        const job = slot.job = queue.shift(queue.lanes[FINISH].length>=config.CLOSING_BURST?16:5);
        metrics.time("queue",performance.now()-job.queuedAt);
        slot.worker.ref();
        slot.since = performance.now();
        slot.timer = setTimeout(() => fail(slot, "render timeout"), 15000);
        try { slot.worker.postMessage(job.input); }
        catch (error) { fail(slot, error.message); }
    }
}

function fail(slot, reason) {
    if (!workers.delete(slot)) return;
    clearTimeout(slot.timer);
    slot.job?.resolve(null); // sent as text, and never retried in case the job itself is the problem
    slot.worker.terminate();
    metrics.error("Worker stopped");
    console.warn("Graphics worker stopped:", reason);
    if (!ready()) {
        for (const job of queue.drain()) job.resolve(null);
    } else dispatch();
    slot.started();
    replace();
}

/** Brings a lost worker back after 1 second, then 2, 4 and so on up to a minute while they keep failing. */
function replace() {
    if (!enabled) return;
    const timer = setTimeout(() => {
        restarts.delete(timer);
        if (!enabled) return;
        metrics.count("restarts");
        spawn();
    }, Math.min(60000, 1000 * 2 ** failures++));
    timer.unref();
    restarts.add(timer);
}

/** Resolves once the worker is ready, or has failed. */
function spawn() {
    let worker;
    try { worker = new Worker(require.resolve("./render-worker")); }
    catch (error) { console.warn("Could not start graphics worker:",error.message); replace(); return Promise.resolve(); }
    const slot = { worker, ready:false, job:null };
    const starting = new Promise(resolve => { slot.started = resolve; });
    workers.add(slot);
    slot.timer = setTimeout(() => fail(slot, "startup timeout"), 20000);
    worker.on("error", error => fail(slot,error.message));
    worker.on("exit", code => fail(slot,"exit "+code));
    worker.on("message", data => {
        if (!workers.has(slot)) return;
        clearTimeout(slot.timer);
        if (data === "ready") {
            slot.ready = true;
            slot.started();
        } else {
            if (data?.error) { metrics.error("Render failed"); console.warn("Image unavailable:",data.error); }
            const { input, resolve } = slot.job, drawn = data instanceof Uint8Array;
            if (drawn) { failures = 0; metrics.time(input.method, performance.now() - slot.since); }
            resolve(drawn ? Buffer.from(data.buffer) : null);
            slot.job = null;
        }
        worker.unref();
        dispatch();
    });
    return starting;
}

function start(count = defaultCount) {
    if (enabled || !render.available() || count === 0) return Promise.resolve();
    enabled = true;
    failures = 0;
    return Promise.all(Array.from({ length: count }, spawn));
}

async function stop() {
    enabled = false;
    cache = new WeakMap();
    saved.clear(); inFlight.clear(); bytes=0;
    for (const timer of restarts) clearTimeout(timer);
    restarts.clear();
    for (const job of queue.drain()) job.resolve(null);
    await Promise.all([...workers].map(slot => {
        workers.delete(slot);
        clearTimeout(slot.timer);
        slot.started();
        slot.job?.resolve(null);
        return slot.worker.terminate();
    }));
}

// Offline tools can still render synchronously. In production the same unchanged
// board reuses the exact Buffer, so Discord can keep its uploaded attachment.
// Only supersede a still-queued update of the same mutable card. Permanent
// wickets, over summaries and shared scorecards must always run to completion.
function cancel(owner) {
    const prior=cache.get(owner);
    if (!prior?.job || !queue.remove(prior.job)) return false;
    cache.delete(owner);
    metrics.count("cancelled");
    prior.job.cancelled=true; prior.job.resolve(null);
    return true;
}
function release(owner) {
    cancel(owner);
    cache.delete(owner);
}
function draw(method, args, owner, priority = priorityOf[method] ?? REQUEST) {
    if (!enabled) {
        try { return render[method](...args); }
        catch (error) { console.error("Could not draw an image:",error); return null; }
    }
    const key = owner && method+JSON.stringify(args[0]);
    const last = owner && cache.get(owner);
    if (last && last.key === key) { metrics.count("reused"); return last.image; }
    if (last) cancel(owner);
    // Include actual data, page, scope, team names and avatar bytes. A new
    // result changes the key without invalidating unrelated players' cards.
    const shared = !owner && reusable.has(method) &&
        createHash("sha256").update(method).update(serialize(args)).digest("hex");
    if (shared && saved.has(shared)) {
        const data=saved.get(shared);
        saved.delete(shared); saved.set(shared,data);
        metrics.count("reused");
        return Promise.resolve(data);
    }
    if (shared && inFlight.has(shared)) {
        const job=inFlight.get(shared);
        if (priority<job.priority && queue.remove(job)) queue.push(job,priority);
        metrics.count("reused");
        return job.image;
    }
    if (!ready() || queue.length>=maxPending || (priority===BROWSE && queue.lanes[BROWSE].length>=maxBrowse)) {
        metrics.count("textOnly"); return null;
    }
    const snapshot=structuredClone(method==="liveImage"?[args[0]]:args);
    const job={input:{method,args:snapshot}};
    const image=job.image=new Promise(resolve=>{job.resolve=resolve;});
    if (shared) inFlight.set(shared,job);
    if (owner) cache.set(owner,{key,image,job});
    image.then(data=>{
        if (shared && inFlight.get(shared)===job) {
            inFlight.delete(shared);
            retain(shared,data);
        }
        if (owner && cache.get(owner)?.image===image) {
            if (!data) cache.delete(owner);
            else cache.set(owner,{key,image});
        }
        if (!job.cancelled) metrics.count(data?"drawn":"textOnly");
    });
    queue.push(job,priority);
    dispatch();
    return image;
}

module.exports = { start, stop, draw, cancel, release, busy: () => queue.length > workers.size * 2,
    status: () => ({workers:ready(), queued:queue.length, cached:saved.size, bytes}) };
