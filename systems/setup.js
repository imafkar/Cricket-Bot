// The lobby card, its expiry timer, and the toss.
const config = require("../config");
const store = require("./lobbies");
const discord = require("./discord");
const flow = require("./flow");
const views = require("../utils/views");
const { captainOf, findPlayer, other } = require("./players");

const expiry = new WeakMap(), tossTimers = new WeakMap(), queues = new WeakMap();

// ------------------------------------
// LOBBY CARD
// ------------------------------------

/** repost = move the card to the bottom of the chat. */
const shownRoles=new WeakMap();
function roleUpdates(lobby,silent){
    if(lobby.started || lobby.quick || lobby.mode==="duel")return;
    const updates=[],users=[];
    for(const p of [...lobby.teamA,...lobby.teamB]){
        if(p.isBot)continue;
        const last=shownRoles.get(p);
        shownRoles.set(p,{role:p.role,claim:p.firstClaim});
        if(silent || !last || last.role===p.role || last.claim!==p.firstClaim)continue;
        if(!p.manualRole && p.role!==p.preference?.first)continue;
        users.push(p.id);
        updates.push("<@"+p.id+"> · "+last.role.toUpperCase()+" → **"+p.role.toUpperCase()+"**");
    }
    if(users.length)void discord.post(lobby,{content:updates.join("\n"),allowedMentions:{parse:[],users}});
}
function refresh(lobby, { repost = false, silentRoles=false } = {}) {
    store.save(lobby);
    if(store.isCurrent(lobby))roleUpdates(lobby,silentRoles);
    const next = (queues.get(lobby) || Promise.resolve()).then(async () => {
        if (!store.isCurrent(lobby)) return;
        const payload = await views.lobbyCard(lobby,discord.canAttach(lobby));
        if (!store.isCurrent(lobby)) return;
        const deliver = id => discord.liveCard(lobby, id, payload, {}, () => views.lobbyCard(lobby,false));
        const move = repost || (!lobby.started && flow.isBuried(lobby));
        if (lobby.messageId && !move && await deliver(lobby.messageId)) return;
        const old = lobby.messageId, sent = await deliver(null);
        if (sent) { lobby.messageId = sent.id; flow.resetChatter(lobby); store.save(lobby); if (old) await discord.remove(lobby, old); }
    }).catch(error => console.error("Could not update the lobby card:", error));
    queues.set(lobby, next);
    return next;
}

function armExpiry(lobby) {
    clearTimeout(expiry.get(lobby));
    expiry.set(lobby, setTimeout(async () => {
        if (!store.isCurrent(lobby) || lobby.started) return;
        await close(lobby);
        await discord.post(lobby, { embeds: [views.embed(null, "⏱️ This lobby took too long to start, so I closed it. Use `"+require("../commands/prefix").current(lobby.guildId)+"c` to open a new one.")] });
    }, Math.max(1000, lobby.expiresAt - Date.now())));
}

/** Delete a lobby (and its match, if there is one). */
async function close(lobby) {
    clearTimeout(expiry.get(lobby));
    clearTimeout(tossTimers.get(lobby));
    const id = lobby.messageId;
    const pending=lobby.toss && !lobby.toss.decision && lobby.toss.messageId;
    await flow.cancel(lobby);
    if(pending)await discord.remove(lobby,pending);
    await discord.remove(lobby, id);
}

async function open(lobby) {
    armExpiry(lobby);
    await refresh(lobby);
}

async function begin(lobby) {
    if (!store.isCurrent(lobby) || lobby.started || !store.readiness(lobby).all) return { error: "The match isn't ready to start yet." };
    clearTimeout(expiry.get(lobby));
    clearTimeout(tossTimers.get(lobby));
    const starting = flow.startMatch(lobby); // sets lobby.started straight away, so a double tap can't start twice
    if (!lobby.started) armExpiry(lobby); // A cooldown can block a ranked start.
    refresh(lobby);
    return starting;
}

// ------------------------------------
// TOSS
// ------------------------------------

const flip = (a, b) => (Math.random() < 0.5 ? a : b);
const activeToss = (lobby, toss) => store.isCurrent(lobby) && lobby.toss === toss && !toss.decision;

function tossClock(lobby, toss, ms, step) {
    clearTimeout(tossTimers.get(lobby));
    tossTimers.set(lobby, setTimeout(() => Promise.resolve(step()).catch(e => console.error("Toss failed:", e)), ms));
}

/** Bots answer after a moment. People get two minutes before the toss resets. */
function awaitCaptain(lobby, toss, side, answer) {
    if (findPlayer(lobby, captainOf(lobby, side)).isBot) return tossClock(lobby, toss, config.CATCH_DELAY_MS, () => activeToss(lobby,toss) && answer());
    tossClock(lobby, toss, config.TOSS_TIMEOUT_MS, async () => {
        if (!activeToss(lobby, toss)) return;
        lobby.toss = null;
        await discord.edit(lobby, toss.messageId, { content: "", components: [], attachments: [], embeds: [views.embed(null, "The toss timed out. Either captain or the host can use "+require("../commands/prefix").current(lobby.guildId)+"toss to try again.")] });
        await refresh(lobby);
    });
}

async function startToss(lobby) {
    if(!store.isCurrent(lobby) || lobby.started || lobby.toss)return;
    const toss = lobby.toss = { uid: require("node:crypto").randomBytes(4).toString("hex"), stage: "CALL", callerTeam: flip("A", "B"), call: null, result: null, winner: null, decision: null, messageId: null };
    toss.actingCaptain = captainOf(lobby,toss.callerTeam);
    try { refresh(lobby); }
    catch(error){ lobby.toss=null; throw error; }
    const card = views.tossCard(lobby, discord.canAttach(lobby));
    let sent = await discord.post(lobby, card);
    if (activeToss(lobby,toss) && !sent && card.files?.length) sent = await discord.post(lobby, views.tossCard(lobby,false));
    if (!activeToss(lobby,toss)) return discord.remove(lobby,sent?.id);
    if (!sent) { if (lobby.toss === toss) lobby.toss = null; return refresh(lobby); }
    rememberTossCard(lobby,toss,sent);
    if (activeToss(lobby, toss) && toss.stage === "CALL") awaitCaptain(lobby, toss, toss.callerTeam, () => callToss(lobby, flip("HEADS", "TAILS")));
}

// Keep the displayed buttons and the durable stage in sync on a failed save.
function saveChoice(lobby,toss,changes,retry){
    const before={...toss};
    Object.assign(toss,changes);
    try { store.save(lobby); return true; }
    catch(error){
        Object.assign(toss,before);
        console.error("Toss checkpoint failed",error.message);
        const bot=findPlayer(lobby,toss.actingCaptain)?.isBot;
        if(bot) tossClock(lobby,toss,config.RETRY_MS,()=>activeToss(lobby,toss) && retry());
        else {
            awaitCaptain(lobby,toss,toss.winner||toss.callerTeam,retry);
            void discord.post(lobby,{content:"Couldn't save the toss. Please tap your choice again."});
        }
        return false;
    }
}

async function callToss(lobby, call) {
    const toss = lobby.toss;
    if (!toss || toss.stage !== "CALL" || !store.isCurrent(lobby)) return;
    // Stop the call deadline before the GIF upload. The winner gets a fresh clock.
    clearTimeout(tossTimers.get(lobby));
    const result=flip("HEADS","TAILS");
    const winner=call===result?toss.callerTeam:other(toss.callerTeam);
    if(!saveChoice(lobby,toss,{stage:"DECIDE",call,result,winner,actingCaptain:captainOf(lobby,winner)},
        ()=>callToss(lobby,call)))return;
    await updateToss(lobby, toss);
    if (activeToss(lobby, toss)) awaitCaptain(lobby, toss, toss.winner, () => decideToss(lobby, flip("BAT", "BOWL")));
}

async function decideToss(lobby, decision) {
    const toss = lobby.toss;
    if (!toss || toss.stage !== "DECIDE" || !store.isCurrent(lobby)) return;
    clearTimeout(tossTimers.get(lobby));
    if(!saveChoice(lobby,toss,{stage:"DONE",decision},()=>decideToss(lobby,decision)))return;
    await updateToss(lobby, toss);
    if (lobby.quick) return beginQuick(lobby);
    await refresh(lobby);
}

async function beginQuick(lobby){
    const result=await begin(lobby);
    if(result.error && !lobby.started && store.isCurrent(lobby)){
        await close(lobby);
        await discord.post(lobby,{content:result.error+(lobby.cupId?" Retry this pairing with `"+require("../commands/prefix").current(lobby.guildId)+"cup next` when eligible.":" Please start a new game.")});
    }
    return result;
}

async function updateToss(lobby, toss) {
    const card = views.tossCard(lobby);
    if (await discord.edit(lobby, toss.messageId, card)) return;
    if(!store.isCurrent(lobby)||lobby.toss!==toss)return;
    delete card.files;
    card.embeds[0].setImage(null);
    if (await discord.edit(lobby, toss.messageId, card)) return;
    if(!store.isCurrent(lobby)||lobby.toss!==toss)return;
    const sent = await discord.post(lobby, card);
    if(!store.isCurrent(lobby)||lobby.toss!==toss)return discord.remove(lobby,sent?.id);
    if (sent) rememberTossCard(lobby,toss,sent);
}

function rememberTossCard(lobby,toss,sent){
    toss.messageId = sent.id;
    try { store.save(lobby); }
    catch(error){ console.error("Toss message checkpoint failed",error.message); }
}

/** Restore the original call, result and choice with a fresh deadline. */
async function restore(lobby) {
    if (!lobby.match && lobby.waitingForSlot) {
        if (store.full()) {
            expiry.set(lobby,setTimeout(()=>{
                if (store.isCurrent(lobby) && !lobby.started)
                    restore(lobby).catch(error=>console.error("Quick lobby restore failed",error));
            },config.SLOT_RETRY_MS));
            return;
        }
        delete lobby.waitingForSlot;
    }
    if (lobby.match) {
        const restored = await flow.restore(lobby);
        if (store.isCurrent(lobby) && lobby.messageId) await refresh(lobby);
        return restored;
    }
    if(!lobby.quick && lobby.mode!=="duel" && [...lobby.teamA,...lobby.teamB].some(p=>!p.isBot&&!p.claimSide))store.settle(lobby);
    const toss = lobby.toss;
    if (toss && !toss.decision) {
        // Preserve the same pending choice on restart, including already-visible buttons.
        toss.actingCaptain = captainOf(lobby,toss.winner || toss.callerTeam);
        toss.uid ??= require("node:crypto").randomBytes(4).toString("hex");
        await updateToss(lobby,toss);
        if (!store.isCurrent(lobby) || lobby.started) return;
        if (activeToss(lobby,toss)) {
            if (toss.stage === "CALL") awaitCaptain(lobby,toss,toss.callerTeam,() => callToss(lobby,flip("HEADS","TAILS")));
            else awaitCaptain(lobby,toss,toss.winner,() => decideToss(lobby,flip("BAT","BOWL")));
        }
    }
    if (lobby.quick && !toss && lobby.mode === "chase") lobby.toss = {winner:"A",decision:"BAT",stage:"DONE"};
    if (lobby.quick && lobby.toss?.decision) return beginQuick(lobby);
    lobby.expiresAt = Math.max(lobby.expiresAt, Date.now() + 2 * 60 * 1000);
    armExpiry(lobby);
    await refresh(lobby);
    if (lobby.quick && !lobby.toss) await startToss(lobby);
}

module.exports = { refresh, open, close, begin, startToss, callToss, decideToss, restore };
