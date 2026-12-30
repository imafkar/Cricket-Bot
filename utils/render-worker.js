// Render jobs receive plain snapshots only. Discord clients and SQLite stay on the main thread.
const { parentPort } = require("node:worker_threads");
const render = require("./render");

parentPort.on("message", async ({ method, args }) => {
    try {
        if (method === "liveImage") args.push({}); // cache ownership stays with the main thread
        if ((method === "potmImage" || method === "wicketImage") && args[1]) args[1] = Buffer.from(args[1]);
        const png = await render[method](...args);
        if (!png) return parentPort.postMessage(null);
        const bytes = Uint8Array.from(png);
        parentPort.postMessage(bytes, [bytes.buffer]);
    } catch (error) {
        parentPort.postMessage({ error: error.message });
    }
});
parentPort.postMessage("ready");
