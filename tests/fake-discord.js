// A pretend Discord that enforces the real message limits, so tests never need a token.
const { MessageFlags } = require("discord.js");
const assert = require("node:assert/strict");
const discord = require("../systems/discord");
const store = require("../systems/lobbies");
const flow = require("../systems/flow");
const { handleCommand } = require("../commands");
const { handleInteraction } = require("../commands/buttons");

const json = x => (x?.toJSON ? x.toJSON() : x);
function normal(payload) {
    const p = typeof payload === "string" ? { content: payload } : payload;
    return { ...p, embeds: p.embeds?.map(json), components: p.components?.map(json) };
}
function check(p, { editing = false } = {}) {
    assert((p.content || "").length <= 2000, "content over 2000");
    let total = 0;
    for (const e of p.embeds || []) {
        assert(e.title || e.description || e.fields?.length || e.image, "empty embed");
        assert((e.title || "").length <= 256 && (e.description || "").length <= 4096, "embed text too long");
        assert((e.fields || []).length <= 25);
        for (const f of e.fields || []) assert(f.name.length >= 1 && f.name.length <= 256 && f.value.length >= 1 && f.value.length <= 1024, `field length: ${f.name}`);
        total += (e.title || "").length + (e.description || "").length + (e.author?.name || "").length + (e.footer?.text || "").length;
        total += (e.fields || []).reduce((s, f) => s + f.name.length + f.value.length, 0);
        const ref = (e.image?.url || e.thumbnail?.url || "").match(/^attachment:\/\/(.+)/);
        if (ref) assert(p.files?.some(f => f.name === ref[1]), `missing file ${ref[1]}`);
        const words = [e.title, e.description, e.footer?.text, ...(e.fields || []).flatMap(f => [f.name, f.value])].filter(Boolean).join(" ");
        assert(!/undefined|NaN|\[object|\bnull\b|Infinity/.test(words), `bad text: ${words}`);
    }
    assert(total <= 6000, "embeds over 6000");
    const ids = [];
    assert((p.components || []).length <= 5);
    for (const r of p.components || []) {
        assert(r.components.length >= 1 && r.components.length <= 5, "bad row");
        for (const c of r.components) {
            ids.push(c.custom_id);
            assert(c.custom_id.length <= 100);
            if (c.type === 2) assert(c.label ? c.label.length <= 80 : c.emoji?.id || c.emoji?.name, "button label or emoji");
            if (c.options) {
                assert(r.components.length === 1 && c.options.length >= 1 && c.options.length <= 25, "menu options");
                assert.equal(new Set(c.options.map(o => o.value)).size, c.options.length, "duplicate options");
                for (const o of c.options) assert(o.label.length >= 1 && o.label.length <= 100 && (o.description || "").length <= 100, "option text");
            }
        }
    }
    assert.equal(new Set(ids).size, ids.length, "duplicate button ids");
    if (!editing) assert(p.content || p.embeds?.length || p.files?.length, "empty message");
}

let seq = 1000;
class Channel {
    constructor(id) {
        this.id = id; this.all = []; this.live = new Map(); this.failSends = 0; this.edits = 0; this.problems = [];
        this.messages = {
            edit: async (mid, payload) => {
                const m = this.live.get(String(mid));
                if (!m) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
                const p = normal(payload);
                this.verify(p, { editing: true });
                this.edits++;
                Object.assign(m, p);
                return m;
            },
            delete: async mid => { if (!this.live.delete(String(mid))) throw Object.assign(new Error("Unknown Message"), { code: 10008 }); }
        };
    }
    verify(p, o) { try { check(p, o); } catch (e) { this.problems.push(e.message); throw e; } }
    async send(payload) {
        if (this.failSends > 0) { this.failSends--; throw new Error("Missing Access"); }
        const p = normal(payload);
        this.verify(p);
        const m = { id: String(++seq), ...p, delete: async () => this.live.delete(m.id) };
        this.all.push({ ...p, id: m.id });
        this.live.set(m.id, m);
        return m;
    }
    /** Everything ever sent, as one searchable string. */
    text() { return this.all.map(m => JSON.stringify([m.content, m.embeds])).join("\n"); }
    last() { return this.all.at(-1); }
}

function world(id = `chan${++seq}`) {
    const channel = new Channel(id), dms = [];
    const w = { channel, dms, dmsClosed: false };
    worlds.set(id, w);
    discord.setClient({
        channels: { fetch: async cid => worlds.get(cid).channel },
        users: { fetch: async uid => ({ id: uid, send: async t => { if (w.dmsClosed) throw new Error("Cannot send messages to this user"); dms.push({ uid, t }); } }) }
    });
    const account = uid => ({ id: uid, username: `user${uid}`, globalName: null });
    const member = (uid, name, admin) => ({ displayName: name || `Player${uid}`, permissions: { has: () => Boolean(admin) } });
    w.lobby = () => store.lobbies.get(id);
    w.say = async (uid, text, { name, admin, mention } = {}) => {
        if (w.lobby()) flow.noteChatter(w.lobby());
        return handleCommand({
            author: account(uid), member: member(uid, name, admin), guild: { id: "guild", ownerId: "owner" }, channel,
            mentions: { members: { has: id => text.includes("<@"+id+">") }, users: { get: id => text.includes("<@"+id+">") ? account(id) : undefined, first: () => (mention ? account(mention) : undefined) } }, client: { ws: { ping: 20 } }, react: async () => {}
        }, text.replace(/^-/, ""));
    };
    w.start=async uid=>{
        const {replies}=await w.press(uid,"lb:start");
        const prompt=replies[0];
        assert.equal(prompt?.embeds?.[0]?.title,"Confirm match",JSON.stringify(prompt));
        assert.equal(w.lobby().started,false);
        return w.press(uid,prompt.components[0].components[0].custom_id,{message:prompt});
    };
    w.press = async (uid, customId, { values, message, admin, fields } = {}) => {
        if (!customId.includes("~") && /^(lb|ts|pk|ch|mt|np|rm|so)(:|$)/.test(customId)) {
            const l = ["rm","so"].includes(customId) ? store.finished.get(id) : w.lobby();
            if (l) customId += "~" + l.id + (customId.startsWith("ts:") ? "-" + l.toss?.uid :
                customId.startsWith("np:") ? "-" + l.match?.innings.at(-1).number : "");
        }
        const out = { replies: [], updated: null };
        const i = {
            customId, values, channelId: id, guildId: "guild", guild: { ownerId: "owner" }, message: message || { embeds: [] },
            user: account(uid), member: member(uid, null, admin), replied: false, deferred: false,
            showModal:async m=>{out.modal=m.toJSON()},
            fields:{getTextInputValue:key=>fields[key]},
            users:new Map((values||[]).map(id=>[id,account(id)])),
            members:new Map((values||[]).map(id=>[id,member(id)])),
            isModalSubmit:()=>!!fields,
            isButton: () => !values&&!fields, isStringSelectMenu: () => Boolean(values),
            reply: async p => { const n = normal(p); check(n); assert.equal(p.flags, MessageFlags.Ephemeral); i.replied = true; out.replies.push(n); },
            followUp: async p => { out.replies.push(normal(p)); },
            update: async p => { const n = normal(p); check(n, { editing: true }); i.replied = true; out.updated = n; },
            deferUpdate: async () => { i.deferred = true; }
        };
        await handleInteraction(i);
        return out;
    };
    /** Press a number on the card as it looks right now. */
    w.pick = (uid, n) => {
        const ball = w.lobby()?.match?.ball;
        return w.press(uid, `pk:${ball?.id}${ball?.phase[0]}:${n}`);
    };
    return w;
}
const worlds = new Map();
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(test, ms = 4000, what = "condition") {
    const end = Date.now() + ms;
    while (!test()) {
        if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
        await wait(2);
    }
}
module.exports = { world, wait, until, check, normal };
