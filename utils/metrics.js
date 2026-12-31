// Counters behind -performance. Kept in memory only, and reset by a restart.
const { monitorEventLoopDelay } = require("node:perf_hooks");

const SAMPLE_MS = 10000, KEEP = 6; // rates cover the last minute
const totals = {}, times = new Map(), samples = [];
let delay = null, timer = null, peak = 0;

const count = (name, n = 1) => { totals[name] = (totals[name] || 0) + n; };
/** Remembers the last 100 durations for each graphic. */
function time(name, ms) {
    const list = times.get(name) || [];
    list.push(ms);
    if (list.length > 100) list.shift();
    times.set(name, list);
}
function sample(playing) {
    peak = Math.max(peak, playing());
    const cpu = process.cpuUsage();
    samples.push({ at: performance.now(), totals: { ...totals }, cpu: cpu.user + cpu.system, lag: delay.count ? delay.percentile(99) / 1e6 : 0 });
    if (samples.length > KEEP + 1) samples.shift();
    delay.reset();
}
function start(playing) {
    if (timer) return;
    delay = monitorEventLoopDelay({ resolution: 20 });
    delay.enable();
    sample(playing);
    timer = setInterval(sample, SAMPLE_MS, playing);
    timer.unref();
}
function stop() {
    clearInterval(timer);
    delay?.disable();
    timer = null;
    samples.length = peak = 0;
}
const errors = [];
function error(label) {
    errors.unshift({label, at: Date.now()});
    errors.length = Math.min(5, errors.length);
    count("errors");
}
function snapshot() {
    const first = samples[0], cpu = process.cpuUsage();
    const seconds = first ? Math.max(1, (performance.now() - first.at) / 1000) : 1;
    const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];
    return {
        totals: { ...totals }, peak, errors: errors.slice(),
        tails: Object.fromEntries([...times].map(([name,list])=>{
            const sorted=[...list].sort((a,b)=>a-b);
            return [name,[.95,.99].map(q=>sorted[Math.ceil(q*list.length)-1])];
        })),
        rate: name => first ? ((totals[name] || 0) - (first.totals[name] || 0)) / seconds : 0,
        cpu: first ? (cpu.user + cpu.system - first.cpu) / seconds / 1e4 : 0,
        lag: Math.max(0, ...samples.slice(1).map(s => s.lag)),
        times: Object.fromEntries([...times].map(([name, list]) => [name, median(list)]))
    };
}
module.exports = { count, error, time, start, stop, snapshot };
