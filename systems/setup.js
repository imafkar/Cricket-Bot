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
function refresh(lobby, { repost = false } = {}) {
    store.save(lobby);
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
        await discord.post(lobby, { embeds: [views.embed(null, "⏱️ This lobby took too long to start, so I closed it. Use `-c` to open a new one.")] });
    }, Math.max(1000, lobby.expiresAt - Date.now())));
}

/** Delete a lobby (and its match, if there is one). */
async function close(lobby) {
    clearTimeout(expiry.get(lobby));
    clearTimeout(tossTimers.get(lobby));
    const id = lobby.messageId;
    await flow.cancel(lobby);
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
        await discord.edit(lobby, toss.messageId, { content: "", components: [], attachments: [], embeds: [views.embed(null, "The toss timed out. Either captain or the host can use -toss to try again.")] });
        await refresh(lobby);
    });
}

async function startToss(lobby) {
    const toss = lobby.toss = { uid: require("node:crypto").randomBytes(4).toString("hex"), stage: "CALL", callerTeam: flip("A", "B"), call: null, result: null, winner: null, decision: null, messageId: null };
    toss.actingCaptain = captainOf(lobby,toss.callerTeam);
    refresh(lobby);
    const card = views.tossCard(lobby, discord.canAttach(lobby));
    let sent = await discord.post(lobby, card);
    if (!sent && card.files?.length) sent = await discord.post(lobby, views.tossCard(lobby,false));
    if (!sent) { if (lobby.toss === toss) lobby.toss = null; return refresh(lobby); }
    toss.messageId = sent.id;
    store.save(lobby);
    if (activeToss(lobby, toss) && toss.stage === "CALL") awaitCaptain(lobby, toss, toss.callerTeam, () => callToss(lobby, flip("HEADS", "TAILS")));
}

async function callToss(lobby, call) {
    const toss = lobby.toss;
    if (!toss || toss.stage !== "CALL" || !store.isCurrent(lobby)) return;
    // Stop the call deadline before the GIF upload. The winner gets a fresh clock.
    clearTimeout(tossTimers.get(lobby));
    toss.stage = "DECIDE";
    toss.call = call;
    toss.result = flip("HEADS", "TAILS");
    toss.winner = call === toss.result ? toss.callerTeam : other(toss.callerTeam);
    toss.actingCaptain = captainOf(lobby,toss.winner);
    store.save(lobby);
    await updateToss(lobby, toss);
    if (activeToss(lobby, toss)) awaitCaptain(lobby, toss, toss.winner, () => decideToss(lobby, flip("BAT", "BOWL")));
}

async function decideToss(lobby, decision) {
    const toss = lobby.toss;
    if (!toss || toss.stage !== "DECIDE" || !store.isCurrent(lobby)) return;
    clearTimeout(tossTimers.get(lobby));
    toss.stage = "DONE";
    toss.decision = decision;
    store.save(lobby);
    await updateToss(lobby, toss);
    if (lobby.quick && (await begin(lobby)).ok) return;
    await refresh(lobby);
}

async function updateToss(lobby, toss) {
    const card = views.tossCard(lobby);
    if (await discord.edit(lobby, toss.messageId, card)) return;
    delete card.files;
    card.embeds[0].setImage(null);
    if (await discord.edit(lobby, toss.messageId, card)) return;
    const sent = await discord.post(lobby, card);
    if (sent) { toss.messageId = sent.id; store.save(lobby); }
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
    if (lobby.quick && lobby.toss?.decision) return begin(lobby);
    lobby.expiresAt = Math.max(lobby.expiresAt, Date.now() + 2 * 60 * 1000);
    armExpiry(lobby);
    await refresh(lobby);
    if (lobby.quick && !lobby.toss) await startToss(lobby);
}

module.exports = { refresh, open, close, begin, startToss, callToss, decideToss, restore };
