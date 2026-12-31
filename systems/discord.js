// The only place that sends, edits or deletes channel messages.
// Failures are logged and return null, so one bad request can't crash a match.
const traffic = require("./traffic");
const config = require("../config");
const permissions = require("./permissions");
const taps = require("./taps");
const metrics = require("../utils/metrics");

// Bound multipart transfers across matches. Discord.js still enforces its route limits.
// Plain edits, picks and message deletions never wait behind an image upload.
const { PriorityQueue,LIVE,EVENT,FINISH,REQUEST,BROWSE } = require("../utils/priority");
const waiting = new PriorityQueue();
const priorities = {live:LIVE,over:EVENT,wicket:EVENT,retired:EVENT,innings:FINISH,bowling:FINISH,
    result:FINISH,player:FINISH,profile:BROWSE,leaders:BROWSE};
const priorityOf = payload => payload.files?.some(f=>f.name?.startsWith("result."))?FINISH:priorities[payload.files?.[0]?.name?.split(".")[0]] ?? REQUEST;
const status = () => ({active,waiting:waiting.length});
let active = 0;
async function upload(payload, send) {
    if (!payload.files?.length) return send(payload);
    const start=performance.now();
    if (active >= config.UPLOAD_CONCURRENCY) await new Promise(resolve => waiting.push({resolve},priorityOf(payload)));
    else active++;
    metrics.time("uploadWait",performance.now()-start);
    try { return await send(payload); }
    catch (err) { metrics.error("Upload failed"); throw err; }
    finally {
        if (waiting.length) waiting.shift().resolve();
        else active--;
    }
}
const busy = () => waiting.length > 0 || traffic.waiting()>0;
const canAttach = lobby => permissions.inspect(client?.channels?.cache?.get(lobby.channelId)).attach;

let client = null;
const setClient = c => { client = c; };
const getClient = () => client;

const GONE = new Set([10003, 10008]); // unknown channel / message
function report(action, error) {
    if (!GONE.has(error?.code)) metrics.error("Could not "+action);
    if (!GONE.has(error?.code)) console.error(`Could not ${action}:`, error?.message || error);
    return null;
}
const channelOf = lobby => client.channels.fetch(lobby.channelId);

async function post(lobby, payload) {
    try { return await upload(payload, async data => { metrics.count("requests"); const channel=await channelOf(lobby); return traffic.run(()=>channel.send(data),priorityOf(data)); }); }
    catch (error) { return report("send a message", error); }
}
async function edit(lobby, id, payload) {
    if (!id) return null;
    try { return await upload(payload, async data => { metrics.count("requests"); const channel=await channelOf(lobby); return traffic.run(()=>channel.messages.edit(id,data),priorityOf(data)); }); }
    catch (error) { return report("edit a message", error); }
}
// Reuse the existing file when the timer or a pick indicator changes.
// The next scored ball replaces it instead of accumulating attachments.
async function liveCard(lobby, id, payload, cache, fallback) {
    try {
        const channel = await channelOf(lobby);
        const deliver = async data => {
            const edited = id && await taps.edit(id, data);
            if (edited) return edited;
            metrics.count("requests");
            return traffic.run(()=>id ? channel.messages.edit(id,data) : channel.send(data), LIVE);
        };
        const data = payload.files?.[0]?.attachment;
        if (!data) return await deliver(payload);
        if (!permissions.inspect(channel).attach) return await deliver(fallback());
        const old = cache.strip;
        if (id && old?.messageId === id && old.data === data) {
            const card = payload.embeds[0].toJSON();
            card.image = { url: old.url };
            return await deliver({ ...payload, embeds:[card], files:[], attachments:[{id:old.id}] });
        }
        try {
            const message = await upload({ ...payload, attachments:[] },deliver);
            const file = message.attachments?.find?.(a => a.name === payload.files[0].name);
            cache.strip = file?.url ? { messageId:message.id, data, id:file.id, url:file.url } : null;
            return message;
        } catch (error) {
            if (![50013,50035,40005].includes(error.code) && error.status !== 413) throw error;
            return await deliver(fallback());
        }
    } catch (error) { return report(id ? "edit a message" : "send a message",error); }
}

async function remove(lobby, id, defer=false) {
    if (!id) return;
    if (await taps.remove(id)) return;
    if (defer) await traffic.deferCleanup();
    metrics.count("requests");
    try { const channel=await channelOf(lobby); await traffic.run(()=>channel.messages.delete(id),BROWSE); }
    catch (error) { report("delete a message", error); }
}

// Reuse a tapped live message only for a standalone last-over highlight.
// No new ping or public follow-up is needed. Expired taps use the normal path.
async function keepOver(id,card){
    if(!taps.has(id) || !card?.files?.[0]?.name?.startsWith("over."))return false;
    const payload={content:"",embeds:card.embeds,files:card.files,attachments:[],components:[],allowedMentions:{parse:[]}};
    try {
        return Boolean(await upload(payload,data=>taps.edit(id,data)));
    } catch {return false;}
    finally { taps.forget(id); }
}

function sendCommand(channel,payload){
    return upload(payload,data=>traffic.run(()=>channel.send(data),priorityOf(data)));
}

module.exports = { sendCommand, keepOver, status, busy, canAttach, upload, setClient, getClient, post, edit, liveCard, remove };
