// The only place that sends, edits or deletes channel messages.
// Failures are logged and return null, so one bad request can't crash a match.
const traffic = require("./traffic");
const config = require("../config");
const permissions = require("./permissions");
const taps = require("./taps");
const metrics = require("../utils/metrics");
const { relative } = require("../utils/format");

// Bound multipart transfers across matches. Discord.js still enforces its route limits.
// Plain edits, picks and message deletions never wait behind an image upload.
const { PriorityQueue,LIVE,EVENT,FINISH,REQUEST,BROWSE } = require("../utils/priority");
const waiting = new PriorityQueue();
const priorities = {live:LIVE,over:EVENT,wicket:EVENT,retired:EVENT,innings:FINISH,bowling:FINISH,
    result:FINISH,player:FINISH,profile:BROWSE,leaders:BROWSE};
const priorityOf = payload => payload.files?.[0]?.name?.startsWith("theme-")?BROWSE:payload.files?.some(f=>f.name?.startsWith("result."))?FINISH:priorities[payload.files?.[0]?.name?.split(".")[0]] ?? REQUEST;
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
// Recheck time-sensitive messages after channel lookup and request budgeting.
async function postWhen(lobby, build) {
    try {
        const channel = await channelOf(lobby);
        return await traffic.run(() => {
            const payload = build();
            if (!payload) return null;
            metrics.count("requests");
            return channel.send(payload);
        }, REQUEST);
    } catch (error) { return report("send a reminder", error); }
}
async function edit(lobby, id, payload) {
    if (!id) return null;
    try { return await upload(payload, async data => { metrics.count("requests"); const channel=await channelOf(lobby); return traffic.run(()=>channel.messages.edit(id,data),priorityOf(data)); }); }
    catch (error) { return report("edit a message", error); }
}
// Build time-sensitive parts after the interaction ACK or ordinary request queue.
async function dispatchLive(channel, id, build, kind, valid) {
    if (valid && !valid()) return null;
    if (id && taps.has(id)) {
        const edited = await taps.edit(id, build, kind==='live');
        if (edited) {
            metrics.count(kind + "Tap");
            return edited;
        }
    }
    return traffic.run(async () => {
        // A button can be pressed while the ordinary request is waiting.
        if (id && taps.has(id)) {
            const edited = await taps.edit(id, build, kind==='live');
            if (edited) {
                metrics.count(kind + "Tap");
                return edited;
            }
        }
        const data = build();
        if (!data) return null;
        metrics.count("requests");
        metrics.count(id ? kind + "Edit" : "liveSend");
        return id ? channel.messages.edit(id,data) : channel.send(data);
    }, kind==="clock"?REQUEST:LIVE, valid);
}

// Only replace the bot's own deadline line, never a timestamp in a name or note.
function stamp(embed, deadline) {
    const description = embed.description.replace(/((?:Closes|closes|Picked for you) )<t:\d+:R>/,
        (_, label) => label + relative(deadline));
    return { ...embed, description };
}

// A PATCH omitting attachments and components preserves both on the original message.
async function correctClock(lobby, id, cache, deadline, current) {
    const last = cache.visible;
    if (!current() || last?.id !== id || !last.embed?.description) return;
    const embed = stamp(last.embed, deadline);
    if (embed.description === last.embed.description) return;
    try {
        const channel = await channelOf(lobby);
        const sent = await dispatchLive(channel, id, () => {
            if (!current() || cache.visible !== last) return null;
            return { embeds: [embed], allowedMentions: {parse: []} };
        }, "clock", current);
        if (sent) last.embed = embed;
    } catch (error) { report("correct a deadline", error); }
}

// Reuse the existing file when the timer or a pick indicator changes.
// The next scored ball replaces it instead of accumulating attachments.
async function liveCard(lobby, id, payload, cache, fallback, clock, valid) {
    try {
        const channel = await channelOf(lobby);
        const deliver = async body => {
            const source = body.embeds?.[0];
            const embed = source?.toJSON?.() ?? source;
            const image = body.files?.[0]?.attachment ?? (body.attachments?.length ? cache.strip?.data : null);
            const controls = JSON.stringify([body.content, body.components]);
            const last = cache.visible;
            if (id && !clock && last?.id === id && last.image === image && last.controls === controls &&
                JSON.stringify(last.embed) === JSON.stringify(embed)) {
                metrics.count("liveDuplicate");
                return {id};
            }
            let displayed = embed;
            const message = await dispatchLive(channel, id, () => {
                if (valid && !valid())return null;
                if (!clock || !embed?.description) return body;
                clock.estimate = Date.now() + clock.ms;
                displayed = stamp(embed, clock.estimate);
                return { ...body, embeds: [displayed] };
            }, "live",valid);
            if(!message && valid && !valid())return {id, superseded:true};
            const file = message?.attachments?.find?.(a => a.name === body.files?.[0]?.name);
            if (file?.url && displayed?.image) displayed = {...displayed, image: {url: file.url}};
            if (message) cache.visible = {id:message.id, image, controls, embed:displayed};
            return message;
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
            if(message?.superseded)return message;
            const file = message.attachments?.find?.(a => a.name === payload.files[0].name);
            cache.strip = file?.url ? { messageId:message.id, data, id:file.id, url:file.url } : null;
            return message;
        } catch (error) {
            if (![50013,50035,40005].includes(error.code) && error.status !== 413) throw error;
            return await deliver(fallback());
        }
    } catch (error) { return report(id ? "edit a message" : "send a message",error); }
}

const removals=new Map();
function remove(lobby,id,defer=false){
    if(!id)return Promise.resolve();
    if(!removals.has(id)){
        const job=deleteCard(lobby,id,defer).finally(()=>removals.delete(id));
        removals.set(id,job);
    }
    return removals.get(id);
}
async function deleteCard(lobby,id,defer){
    if (await taps.remove(id)) return;
    if (defer) await traffic.deferCleanup();
    try {
        const channel=await channelOf(lobby);
        if(taps.has(id) && await taps.remove(id))return;
        await traffic.run(async()=>{
            if(taps.has(id) && await taps.remove(id))return;
            metrics.count("requests");
            return channel.messages.delete(id);
        },BROWSE);
    }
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

module.exports = { sendCommand, keepOver, status, busy, canAttach, upload, setClient, getClient, post, postWhen, edit, liveCard, correctClock, remove };
