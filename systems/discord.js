// The only place that sends, edits or deletes channel messages.
// Failures are logged and return null, so one bad request can't crash a match.
const config = require("../config");
const permissions = require("./permissions");
const taps = require("./taps");

// Bound multipart transfers across matches. Discord.js still enforces its route limits.
// Plain edits, picks and message deletions never wait behind a PNG upload.
const waiting = [];
let active = 0;
async function upload(payload, send) {
    if (!payload.files?.length) return send(payload);
    if (active >= config.UPLOAD_CONCURRENCY) await new Promise(resolve => waiting.push(resolve));
    else active++;
    try { return await send(payload); }
    finally {
        if (waiting.length) waiting.shift()();
        else active--;
    }
}
const busy = () => waiting.length > 0;
const canAttach = lobby => permissions.inspect(client?.channels?.cache?.get(lobby.channelId)).attach;

let client = null;
const setClient = c => { client = c; };
const getClient = () => client;

const GONE = new Set([10003, 10008]); // unknown channel / message
function report(action, error) {
    if (!GONE.has(error?.code)) console.error(`Could not ${action}:`, error?.message || error);
    return null;
}
const channelOf = lobby => client.channels.fetch(lobby.channelId);

async function post(lobby, payload) {
    try { return await upload(payload, async data => (await channelOf(lobby)).send(data)); }
    catch (error) { return report("send a message", error); }
}
async function edit(lobby, id, payload) {
    if (!id) return null;
    try { return await upload(payload, async data => (await channelOf(lobby)).messages.edit(id, data)); }
    catch (error) { return report("edit a message", error); }
}
// Reuse the existing file when the timer or a pick indicator changes.
// The next scored ball replaces it instead of accumulating attachments.
async function liveCard(lobby, id, payload, cache, fallback) {
    try {
        const channel = await channelOf(lobby);
        const deliver = async data => id ? await taps.edit(id, data) || channel.messages.edit(id, data) : channel.send(data);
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

async function remove(lobby, id) {
    if (!id) return;
    taps.forget(id);
    try { await (await channelOf(lobby)).messages.delete(id); }
    catch (error) { report("delete a message", error); }
}

module.exports = { busy, canAttach, upload, setClient, getClient, post, edit, liveCard, remove };
