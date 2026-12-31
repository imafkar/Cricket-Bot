// Edits the match card through the last button tap on it. Discord does not count interaction
// webhooks towards the bot's 50 requests a second, so busy matches stop queueing behind each other.
// discord.js would count them anyway, so they use a REST client of their own.
const { REST, Routes, MessagePayload, MessageFlags } = require("discord.js");
const metrics = require("../utils/metrics");

const rest = new REST({ version: "10", globalRequestsPerSecond: Infinity, timeout: 8000, retries: 1 });
rest.on("response", () => metrics.count("webhooks"));
rest.on("rateLimited", () => metrics.count("limited"));
const TOKEN_MS = 14 * 60 * 1000;    // Discord allows 15 minutes
const RECEIPT_MS = 1800;
const taps = new Map();             // card message id -> { i, ack, at }, oldest first

// These mean the card itself was refused, so the caller has to change what it sends.
const REFUSED = new Set([10008, 40005, 50013, 50035]);

/** ack = the deferUpdate() promise. The token can't be used until Discord has accepted it. */
function remember(i, ack) {
    const id = i.message?.id;
    if (!i.token || !id) return ack;
    const tap = { i, ack, at: Date.now() };
    taps.delete(id);
    taps.set(id, tap);
    ack.catch(() => { if (taps.get(id) === tap) taps.delete(id); });
    for (const [key, old] of taps) {
        if (Date.now() - old.at < TOKEN_MS) break;
        taps.delete(key);
    }
    return ack;
}
const forget = id => { taps.delete(id); };

/** Returns the edited message, or null when the normal route should be used instead. */
async function edit(id, payload) {
    const tap = taps.get(id);
    if (!tap) return null;
    if (Date.now() - tap.at >= TOKEN_MS) { forget(id); return null; }
    try {
        await tap.ack;
        const { body, files } = await MessagePayload.create(tap.i, { ...payload, attachments: payload.attachments && [...payload.attachments] }).resolveBody().resolveFiles();
        metrics.count("free");
        const message = await rest.patch(Routes.webhookMessage(tap.i.applicationId, tap.i.token), { body, files, auth: false });
        return { id: message.id, attachments: (message.attachments || []).map(a => ({ id: a.id, name: a.filename, url: a.url })) };
    } catch (error) {
        if (REFUSED.has(error?.code) || error?.status === 413) throw error;
        if (taps.get(id) === tap) forget(id);
        return null;
    }
}

/** Deletes a tapped card without using the bot's own request limit. False means use the normal route. */
async function remove(id) {
    const tap = taps.get(id);
    forget(id);
    if (!tap || Date.now() - tap.at >= TOKEN_MS) return false;
    try {
        await tap.ack;
        metrics.count("free");
        await rest.delete(Routes.webhookMessage(tap.i.applicationId, tap.i.token), { auth: false });
        return true;
    } catch (error) { return error?.code === 10008; } // already gone
}

const receipts=new Map();

/** A private note that tidies itself away, so it doesn't cover the next set of buttons. */
async function receipt(i, content) {
    if (!i.token) return i.followUp({ content, flags: MessageFlags.Ephemeral });
    const key=i.channelId+"/"+i.user.id;
    const prior=receipts.get(key);
    const current={};
    receipts.set(key,current);
    if(prior?.remove)prior.remove();
    try{
        const note=await rest.post(Routes.webhook(i.applicationId,i.token),{body:{content,flags:MessageFlags.Ephemeral},auth:false});
        current.remove=()=>{
            clearTimeout(current.timer);
            if(receipts.get(key)===current)receipts.delete(key);
            return rest.delete(Routes.webhookMessage(i.applicationId,i.token,note.id),{auth:false}).catch(()=>{});
        };
        if(receipts.get(key)!==current)return current.remove();
        current.timer=setTimeout(current.remove,content.startsWith("🔒")?RECEIPT_MS:4800).unref();
    }catch(error){
        if(receipts.get(key)===current)receipts.delete(key);
        throw error;
    }
}

const has = id => taps.has(id);

module.exports = { rest, remember, forget, has, edit, remove, receipt };
