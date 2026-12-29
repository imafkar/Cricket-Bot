const { Worker } = require("node:worker_threads");
const { availableParallelism } = require("node:os");
const render = require("./render");

const workers = new Set(), pending = [];
let cache = new WeakMap();
let enabled = false;
const maxPending = 512;
const defaultCount = Math.max(1, Math.min(6, availableParallelism() - 1));

function dispatch() {
    for (const slot of workers) {
        if (!pending.length) break;
        if (!slot.ready || slot.job) continue;
        const job = slot.job = pending.shift();
        slot.worker.ref();
        slot.timer = setTimeout(() => fail(slot, "render timeout"), 15000);
        try { slot.worker.postMessage(job.input); }
        catch (error) { fail(slot, error.message); }
    }
}

function fail(slot, reason) {
    if (!workers.delete(slot)) return;
    clearTimeout(slot.timer);
    slot.job?.resolve(null);
    slot.worker.terminate();
    console.warn("Graphics worker stopped:", reason);
    if (!workers.size) {
        for (const job of pending.splice(0)) job.resolve(null);
    } else dispatch();
    slot.started();
}

function start(count = defaultCount) {
    if (enabled || !render.available() || count === 0) return Promise.resolve();
    enabled = true;
    const starting = [];
    for (let i=0; i<count; i++) {
        let worker;
        try { worker = new Worker(require.resolve("./render-worker")); }
        catch (error) { console.warn("Could not start graphics worker:",error.message); break; }
        const slot = { worker, ready:false, job:null };
        starting.push(new Promise(resolve => { slot.started = resolve; }));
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
                if (data?.error) console.warn("Image unavailable:",data.error);
                slot.job.resolve(data instanceof Uint8Array ? Buffer.from(data.buffer) : null);
                slot.job = null;
            }
            worker.unref();
            dispatch();
        });
    }
    return Promise.all(starting);
}

async function stop() {
    enabled = false;
    cache = new WeakMap();
    for (const job of pending.splice(0)) job.resolve(null);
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
function draw(method, args, owner) {
    if (!enabled) {
        try { return render[method](...args); }
        catch (error) { console.error("Could not draw an image:",error); return null; }
    }
    const key = owner && JSON.stringify(args[0]);
    const last = owner && cache.get(owner);
    if (last && last.key === key) return last.image;
    if (!workers.size || pending.length >= maxPending) return null;
    // Never enqueue the full live innings, or let later mutations change a queued card.
    const snapshot = method === "liveImage" ? [args[0]] : structuredClone(args);
    const image = new Promise(resolve => {
        pending.push({input:{method,args:snapshot}, resolve});
        dispatch();
    });
    if (owner) {
        cache.set(owner,{key,image});
        image.then(data => {
            if (!data && cache.get(owner)?.image === image) cache.delete(owner);
        });
    }
    return image;
}

module.exports = { start, stop, draw, busy: () => pending.length > workers.size * 2,
    status: () => ({workers:workers.size, queued:pending.length}) };
