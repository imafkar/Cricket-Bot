// Everything players see. Each function turns state into a Discord message payload.
const {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder, AttachmentBuilder
} = require("discord.js");
const path = require("node:path");
const config = require("../config");
const engine = require("../systems/engine");
const { ROLE_INFO, ROLE_ORDER } = require("../systems/roleManager");
const { findPlayer, teamOf, teamName, captainOf, isAuto, other, allPlayers } = require("../systems/players");
const { readiness } = require("../systems/lobbies");
const { LEADERBOARDS } = require("../database/db");
const f = require("./format");
const render = require("./render");

const C = config.COLORS;
const sideColor = side => (side === "A" ? C.teamA : C.teamB);
const DOT = { A: "🔵", B: "🟠" };
const button = (id, label, style = ButtonStyle.Secondary, extra = {}) => {
    const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
    if (extra.emoji) b.setEmoji(extra.emoji);
    if (extra.disabled) b.setDisabled(true);
    return b;
};
const row = (...items) => new ActionRowBuilder().addComponents(items);
const embed = (title, description, color = C.brand) => {
    const e = new EmbedBuilder().setColor(color);
    if (title) e.setTitle(title);
    if (description) e.setDescription(description);
    return e;
};
const name = (lobby, id) => f.safe(findPlayer(lobby, id)?.name || "Unknown", 20);
/** Attach a PNG to an embed. If drawing fails, the caller falls back to text. */
function draw(work) {
    try { return work(); } catch (error) { console.error("Could not draw an image:", error); return null; }
}
const png = (buffer, name, description) => new AttachmentBuilder(buffer, { name, description: f.clip(description, 1000) });
/** Mentions people, names bots. */
const tag = p => (p.isBot ? `**${f.safe(p.name)}**` : `<@${p.id}>`);

// ------------------------------------
// LOBBY
// ------------------------------------

function rosterLines(lobby, side) {
    const team = teamOf(lobby, side), offset = side === "A" ? 0 : lobby.teamA.length;
    if (!team.length) return "*Nobody yet*";
    return team
        .map((p, i) => ({ p, n: offset + i + 1 }))
        .sort((a, b) => ROLE_ORDER.indexOf(a.p.role) - ROLE_ORDER.indexOf(b.p.role) || a.n - b.n)
        .map(({ p, n }) => {
            const who = p.isBot ? f.safe(p.name, 18) : `**${f.safe(p.name, 18)}**`;
            return `\`${String(n).padStart(2)}\` ${ROLE_INFO[p.role]?.emoji || "•"} ${who}${p.id === captainOf(lobby, side) ? " 👑" : ""}`;
        }).join("\n");
}

function lobbyCard(lobby) {
    const ready = readiness(lobby);
    const tick = ok => (ok ? "✅" : "⬜");
    const next = lobby.mode === "duel" && !ready.teams ? "Join to face the host in a one-wicket duel." : !ready.teams ? `Get at least ${config.MIN_TEAM} players on each side. **Fill with bots** does it instantly.`
        : !ready.overs ? "The host picks the number of overs below."
        : !ready.toss ? "Either captain or the host can start the toss."
        : "All set. Start the match!";
    const e = embed(null, `Hosted by <@${lobby.hostId}>  ·  closes ${f.relative(lobby.expiresAt)}`, lobby.started ? C.muted : C.brand)
        .setAuthor({ name: "MID WICKET  •  MATCH LOBBY" })
        .addFields(
            { name: `${DOT.A} ${f.safe(lobby.teamAName, 30)}  (${lobby.teamA.length})`, value: rosterLines(lobby, "A"), inline: true },
            { name: `${DOT.B} ${f.safe(lobby.teamBName, 30)}  (${lobby.teamB.length})`, value: rosterLines(lobby, "B"), inline: true },
            {
                name: "Match setup",
                value: `${tick(ready.teams)} Teams  **${lobby.teamA.length} v ${lobby.teamB.length}**\n` +
                    `${tick(ready.overs)} Overs  **${lobby.overs || "not set"}**\n` +
                    `${tick(ready.toss)} Toss  ${ready.toss ? `**${f.safe(teamName(lobby, lobby.toss.winner), 30)}** chose to **${lobby.toss.decision.toLowerCase()}**` : "**not done**"}`
            }
        )
        .setFooter({ text: "👑 captain  •  numbers are for -swap and -kick  •  -help for commands" });
    e.setAuthor({name:"MID WICKET  •  " + (lobby.mode || "classic").toUpperCase() + "  /  " + lobby.difficulty.toUpperCase() + " BOTS"});
    if (lobby.started) {
        e.setDescription(`Hosted by <@${lobby.hostId}>  ·  match in progress`);
        return { content: "", embeds: [e], components: [] };
    }
    e.addFields({ name: "Next step", value: lobby.toss && !ready.toss ? "Waiting for the toss decision." : next });
    if (lobby.mode === "duel" && !lobby.quick) return { content:"",embeds:[e],components:[row(
        button("lb:join","Join duel",ButtonStyle.Success,{disabled:ready.teams}),
        button("lb:leave","Leave"),ready.toss ? button("lb:start","Start duel",ButtonStyle.Success)
        : button("lb:toss","Toss",ButtonStyle.Primary,{disabled:!ready.teams || !!lobby.toss}))] };
    if (lobby.quick) return { content: "", embeds: [e], components: [] };

    const overs = new StringSelectMenuBuilder().setCustomId("lb:overs")
        .setPlaceholder("Choose overs")
        .addOptions(config.OVERS_CHOICES.map(n => ({ label: f.plural(n, "over"), value: String(n), default: n === lobby.overs })));
    return {
        content: "",
        embeds: [e],
        components: [
            row(
                button("lb:join", "Join", ButtonStyle.Success, { emoji: "🏏" }),
                button("lb:leave", "Leave"),
                button("lb:switch", "Switch side", ButtonStyle.Secondary, { emoji: "🔁" }),
                button("lb:fill", "Fill with bots", ButtonStyle.Secondary, { emoji: "🤖" })
            ),
            row(overs),
            row(
                ready.toss
                    ? button("lb:start", "Start match", ButtonStyle.Success, { emoji: "▶️", disabled: !ready.all })
                    : button("lb:toss", "Toss the coin", ButtonStyle.Primary, { emoji: "🪙", disabled: !ready.teams || !ready.overs || Boolean(lobby.toss) }),
                button("lb:bots", `Bots: ${lobby.difficulty}`, lobby.difficulty === "hard" ? ButtonStyle.Danger : ButtonStyle.Secondary)
            )
        ]
    };
}

// ------------------------------------
// TOSS
// ------------------------------------

const COIN = path.join(__dirname, "..", "assets", "piece-coin.png");

function tossCard(lobby) {
    const { stage, callerTeam, call, result, winner, decision } = lobby.toss;
    const caller = findPlayer(lobby, captainOf(lobby, callerTeam));
    const e = embed(null, null, C.gold).setAuthor({ name: "MID WICKET  •  THE TOSS" })
        .setFooter({text: f.plural(lobby.overs,"over") + "  •  " + lobby.teamA.length + " v " + lobby.teamB.length});

    if (stage === "CALL") {
        e.setTitle("🪙 Heads or tails?").setDescription(`${tag(caller)} calls it for **${f.safe(teamName(lobby, callerTeam), 30)}**.`);
        return {
            content: caller.isBot ? "" : `<@${caller.id}>`, embeds: [e],
            components: caller.isBot ? [] : [row(button("ts:HEADS", "Heads", ButtonStyle.Primary), button("ts:TAILS", "Tails", ButtonStyle.Primary))]
        };
    }
    const captain = findPlayer(lobby, captainOf(lobby, winner));
    e.setColor(sideColor(winner));
    const side = result === "HEADS" ? "Heads" : "Tails";
    e.setTitle(`🪙 It's ${side}!`).setThumbnail("attachment://piece-coin.png");
    const image = { files: [new AttachmentBuilder(COIN, { name: "piece-coin.png" })], attachments: [] };
    const called = `${f.safe(caller.name)} called ${call === "HEADS" ? "heads" : "tails"}.`;

    if (stage === "DECIDE") {
        e.setDescription(`${called}\n**${f.safe(teamName(lobby, winner), 30)}** win the toss. ${tag(captain)}, bat or bowl first?`);
        return {
            content: captain.isBot ? "" : `<@${captain.id}>`, embeds: [e], ...image,
            components: captain.isBot ? [] : [row(
                button("ts:BAT", "Bat first", ButtonStyle.Success, { emoji: "🏏" }),
                button("ts:BOWL", "Bowl first", ButtonStyle.Primary, { emoji: "🎯" })
            )]
        };
    }
    e.setDescription(`${called}\n**${f.safe(teamName(lobby, winner), 30)}** won the toss and chose to **${decision === "BAT" ? "bat" : "bowl"} first**.`);
    return {
        content: "", embeds: [e], ...image,
        components: lobby.started || lobby.quick ? [] : [row(button("lb:start", "Start match", ButtonStyle.Success, { emoji: "▶️" }))]
    };
}

// ------------------------------------
// LIVE MATCH CARD
// ------------------------------------

const over = require("./over");
const delivery = inn => Math.floor(inn.balls / 6) + "." + (inn.balls % 6 + 1);

function liveCard(lobby, images = true) {
    const inn = engine.cur(lobby.match);
    const row = over.current(inn);
    const image = row && images && !over.hasEmojis() && draw(() => render.overImage(inn));
    const payload = matchCard(lobby, image ? null : over.inline(row));
    payload.attachments = [];
    if (image) {
        payload.embeds[0].setImage("attachment://over.png");
        payload.files = [png(image,"over.png",over.alt(row))];
    }
    return scoped(lobby,payload);
}

function chaseLine(match, inn) {
    const need = Math.max(0, match.target - inn.score), left = match.maxOvers * 6 - inn.balls;
    const rate = left ? (need * 6 / left).toFixed(1) : "-";
    return `Need **${need}** off **${f.plural(left, "ball")}**  ·  target ${match.target}  ·  RRR ${rate}`;
}

function rateLine(match, inn) {
    if (!inn.balls) return "First ball coming up";
    const rate = inn.score * 6 / inn.balls;
    return `Run rate **${rate.toFixed(1)}**  ·  projected **${Math.round(rate * match.maxOvers)}**`;
}

function matchCard(lobby,overLine) {
    const match = lobby.match, inn = engine.cur(match), ball = match.ball;
    const P = id => findPlayer(lobby, id);
    const bat = id => {
        const st = inn.stats[id];
        return `**${name(lobby, id)}**${isAuto(P(id)) && !P(id).isBot ? " 🤖" : ""}  ${st.runs} (${st.balls})`;
    };
    const bowler = inn.stats[inn.bowler];
    const asking = kind => match.choice?.tasks.find(t => t.kind === kind && !t.done);
    const choosing = id => asking("batter")?.replaces === id;
    const catching = ball?.phase === "CATCH";
    const label = match.challenge ? "CHASE CHALLENGE" : lobby.mode === "duel" ? "DUEL" : match.superOver || lobby.mode === "sprint" ? "SUPER OVER" : `${inn.number === 1 ? "1ST" : "2ND"} INNINGS`;

    const e = embed(
        `${f.safe(teamName(lobby, inn.batting), 30)}  ${inn.score}/${inn.wickets}`,
        [
            `**${f.overs(inn.balls)}** / ${match.maxOvers} overs`,
            inn.number === 2 ? chaseLine(match, inn) : rateLine(match, inn),
            "",
            `🏏 ${asking("openers") || choosing(inn.striker) ? "*to be chosen*" : bat(inn.striker)}`,
            inn.solo ? null : `▫️ ${asking("openers") || choosing(inn.nonStriker) ? "*to be chosen*" : bat(inn.nonStriker)}`,
            `🎯 ${asking("bowler") ? "*to be chosen*" : `**${name(lobby, inn.bowler)}**  ${bowler.wickets}-${bowler.runsConceded} (${f.overs(bowler.ballsBowled)})`}`,
            inn.solo ? null : `Partnership **${inn.partnership.runs}** (${inn.partnership.balls})  ·  CRR **${f.economy(inn.score, inn.balls)}**`,
            overLine
        ].filter(v => v !== null).join("\n"),
        catching ? C.gold : sideColor(inn.batting)
    ).setAuthor({ name: `MID WICKET  •  ${label}` });

    if (inn.gif && !catching) e.setThumbnail(inn.gif);
    if (inn.last && !catching) e.addFields({ name: "Last ball", value: f.clip(inn.last, 900) });

    if (match.status === "PAUSED") {
        e.addFields({ name: "⏸️ Match paused", value: (match.pauseReason || "Paused.") + " Press **Resume** when ready." + (match.result ? "" : " Closes after " + config.PAUSED_TIMEOUT_MS / 60000 + " minutes.") });
        return { content: "", embeds: [e], components: [row(button("mt:resume", "Resume match", ButtonStyle.Success, { emoji: "▶️" }), button("mt:score", "Scorecard"))] };
    }

    if (match.choice) return choiceCard(lobby, e);

    let content = "";
    const components = [];
    if (match.nextAt && !ball) {
        const seconds = Math.max(1, Math.ceil((match.nextAt - Date.now()) / 1000));
        e.addFields({
            name: "⏳ Next ball " + delivery(inn) + " in " + seconds + "s",
            value: "🏏 " + name(lobby,inn.striker) + "  ·  🎯 " + name(lobby,inn.bowler) + "\nNumber buttons open after the countdown."
        });
    }
    if (ball) {
        const state = (id, picked) => `${picked ? "✅" : "⏳"} ${name(lobby, id)}`;
        const waiting = ball.deadline && !ball.locked;
        const clock = waiting ? "\n⏱️ Picks close " + f.relative(ball.deadline)
            : ball.resolveAt ? "\n⏳ Result " + f.relative(ball.resolveAt) : "";
        const oneIn = catching ? (ball.cBat !== null || ball.cField !== null) : (ball.bat !== null || ball.bowl !== null);
        const status = waiting && oneIn ? "Waiting for " + name(lobby,catching
            ? (ball.cBat === null ? inn.striker : ball.fielderId)
            : (ball.bat === null ? inn.striker : inn.bowler)) : "Pick now";
        const people = ids => ids.map(P).filter(p => p && !isAuto(p)).map(p => `<@${p.id}>`).join(" ");
        if (catching) {
            e.addFields({
                name: "🧤 Catch " + delivery(inn) + "  ·  " + (waiting ? status + "  ·  1–3" : "Resolving"),
                value: `Same number and it's **caught**. Different and it's **dropped**.\n${state(inn.striker, ball.cBat !== null)} (batter)  ${state(ball.fielderId, ball.cField !== null)} (fielder)${clock}`
            });
            content = people([inn.striker, ball.fielderId]);
            if (waiting) components.push(row(...[1, 2, 3].map(n => button(`pk:${ball.id}C:${n}`, String(n), ButtonStyle.Success))));
        } else {
            e.addFields({
                name: "🏏 Ball " + delivery(inn) + "  ·  " + (waiting ? status + (P(inn.striker).role === "bowl" ? "  ·  Bat 0–4, bowl 0–6" : "  ·  0–6") : "Autoplay"),
                value: `${state(inn.striker, ball.bat !== null)} (batting)  ${state(inn.bowler, ball.bowl !== null)} (bowling)${clock}`
            });
            content = people([inn.striker, inn.bowler]);
            if (waiting) {
                const key = n => button(`pk:${ball.id}B:${n}`, String(n), ButtonStyle.Primary);
                components.push(row(...[0, 1, 2, 3, 4].map(key)), row(key(5), key(6)));
            }
        }
    }
    const tools = [button("mt:captain", "Captain", ButtonStyle.Secondary, { emoji: "👑" }), button("mt:score", "Scorecard", ButtonStyle.Secondary, { emoji: "📋" })];
    if (inn.solo) tools.shift();
    tools.push(button("mt:analysis", "Analysis", ButtonStyle.Secondary, { emoji: "📈" }));
    components.push(row(...tools));
    return { content, embeds: [e], components };
}

const CHOICES = {
    openers: { ask: "the opening pair", placeholder: "Choose two openers" },
    batter: { ask: "the next batter", placeholder: "Choose the next batter" },
    bowler: { ask: "the bowler", placeholder: "Choose the bowler" }
};

/** The live card while captains choose. Each captain only controls their own dropdown. */
function choiceCard(lobby, e) {
    const { choice } = lobby.match, inn = engine.cur(lobby.match);
    const open = choice.tasks.filter(t => !t.done);
    const role = id => ROLE_INFO[findPlayer(lobby, id).role]?.name || "";
    e.addFields({
        name: "👑 Captains choosing for ball " + delivery(inn),
        value: choice.tasks.map(t => `${t.done ? "✅" : "⏳"} **${name(lobby, t.captain)}** picks ${CHOICES[t.kind].ask}`).join("\n") +
            `\nI'll choose if there's no answer ${f.relative(choice.deadline)}`
    });
    const rows = open.map(t => {
        const auto = t.kind === "bowler" ? inn.bowler : t.kind === "batter" ? t.replaces : null;
        const describe = id => {
            const st = inn.stats[id];
            if (t.kind !== "bowler") return `${role(id)}${st.balls ? ` · ${st.runs} (${st.balls})` : ""}`;
            return `${role(id)}${st.ballsBowled ? ` · ${st.wickets}-${st.runsConceded} (${f.overs(st.ballsBowled)})` : " · yet to bowl"}`;
        };
        const menu = new StringSelectMenuBuilder().setCustomId(`ch:${choice.id}:${t.kind}`)
            .setPlaceholder(CHOICES[t.kind].placeholder)
            .addOptions(t.options.slice(0, 24).map(id => ({ label: f.clip(findPlayer(lobby, id).name, 90), value: id, description: describe(id) })));
        // Discord needs one answer from "auto", but exactly two for openers.
        if (t.kind === "openers") menu.setMinValues(2).setMaxValues(2);
        else menu.addOptions({ label: "Choose for me", value: "auto", description: f.clip(`That would be ${findPlayer(lobby, auto).name}`, 90), emoji: "🎲" });
        return row(menu);
    });
    return {
        content: [...new Set(open.map(t => t.captain))].map(id => `<@${id}>`).join(" "),
        embeds: [e], components: [...rows, row(
            ...(open.some(t => t.kind === "openers") ? [button(`ch:${choice.id}:openers:auto`, "Usual openers", ButtonStyle.Secondary, { emoji: "🎲" })] : []),
            button("mt:score", "Scorecard", ButtonStyle.Secondary, { emoji: "📋" })
        )]
    };
}

// The catch GIFs you chose.
const GIFS = {
    keeperCatch: "https://tenor.com/pSFLKBZ62Zf.gif", catch: "https://tenor.com/sQlTeMe8h9s.gif",
    keeperDrop: "https://tenor.com/b0je2.gif", drop: "https://tenor.com/gkCOp09NgAq.gif"
};
const isKeeper = (lobby, id) => findPlayer(lobby, id)?.role === "wk";

function wicketCard(lobby, inn, wicket, incomingId, line) {
    const st = inn.stats[wicket.batterId];
    const duck = st.runs === 0 && wicket.how !== "Timed out" ? " 🦆" : "";
    const e = embed("☝️ WICKET!", [
        line,
        `**${name(lobby, wicket.batterId)}**  ${st.runs} (${st.balls})${duck}`,
        `*${f.safe(wicket.text, 60)}*`,
        "",
        `${f.safe(teamName(lobby, inn.batting), 30)} **${wicket.score}/${wicket.wicket}** after ${wicket.over} overs`,
        `Partnership: ${wicket.partnership.runs} (${wicket.partnership.balls})`,
        incomingId ? `Next in: **${name(lobby, incomingId)}**` : null
    ].filter(v => v !== null && v !== undefined).join("\n"), C.wicket);
    if (wicket.how === "Caught") e.setImage(isKeeper(lobby, wicket.fielderId) ? GIFS.keeperCatch : GIFS.catch);
    return { embeds: [e] };
}

const dropGif = (lobby, fielderId) => (isKeeper(lobby, fielderId) ? GIFS.keeperDrop : GIFS.drop);

function milestoneCard(lobby, inn, m) {
    const who = `**${name(lobby, m.playerId)}**`, st = inn.stats[m.playerId];
    const text = {
        BAT: () => [m.mark >= 100 ? `💯 ${m.mark} up!` : "⭐ Fifty!", `${who} reaches **${m.mark}** off ${st.balls} balls, with ${st.fours} fours and ${st.sixes} sixes.`],
        HATTRICK: () => ["🎩 HAT-TRICK!", `Three wickets in three balls for ${who}!`],
        FIVE: () => ["🔥 Five wickets!", `${who} has **${st.wickets}-${st.runsConceded}**.`]
    }[m.type]();
    return { embeds: [embed(...text, C.gold)] };
}

const noteCard = notes => ({ embeds: [embed("⌛ Out of time", notes.map(n => f.safe(n.text, 200)).join("\n"), C.gold)] });

function startCard(lobby) {
    const match = lobby.match, inn = engine.cur(match);
    const title = match.challenge ? "🎯 Chase " + match.target + " in " + f.plural(match.maxOvers, "over") : inn.solo ? "⚔️ Duel · one wicket each" : match.superOver || lobby.mode === "sprint" ? "⚡ Super Over!" : `🏏 Match on!  ${f.plural(match.maxOvers, "over")} a side`;
    const lines = [
        `**${f.safe(teamName(lobby, inn.batting), 30)}** bat first against **${f.safe(teamName(lobby, inn.bowling), 30)}**.`,
        "",
        inn.solo ? "Pick 0–6. Matching numbers end the innings." : match.superOver || lobby.mode === "sprint" ? "One over each. Two wickets and you're all out." : "The batter and bowler each pick a number on the card below. **Different** numbers score the batter's runs. **The same** number means trouble."
    ];
    return { embeds: [embed(title, lines.join("\n"), sideColor(inn.batting))] };
}

function breakCard(lobby, images = true) {
    const match = lobby.match, [first, second] = match.innings, summary = summarise(lobby);
    const image = images && draw(() => render.inningsImage(summary, 0));
    const e = embed(`Innings break: ${f.safe(teamName(lobby, second.batting), 30)} need ${match.target}`,
        `${image ? "" : `**${f.safe(teamName(lobby, first.batting), 30)}** made **${first.score}/${first.wickets}** in ${f.overs(first.balls)} overs.\n`}` +
        `That's **${(match.target / match.maxOvers).toFixed(1)}** an over from ${f.plural(match.maxOvers, "over")}.`, sideColor(second.batting));
    if (!image) return { embeds: [e], components: [row(button("sc:live:1", "Scorecard", ButtonStyle.Secondary, { emoji: "📋" }))] };
    e.setImage("attachment://innings.png");
    return { embeds: [e], files: [png(image, "innings.png", inningsAlt(summary, 0))] };
}

const potmLine = (lobby, { id, stats: st, points }) => {
    const batted = lobby.match.innings.some(i => i.batted.includes(id));
    return [`**${name(lobby, id)}**`, batted && `${st.runs} (${st.balls})`, st.ballsBowled && `${st.wickets}-${st.runsConceded}`,
        st.catches && f.plural(st.catches, "catch").replace("catchs", "catches"), `${points} points`].filter(Boolean).join("  ·  ");
};

/** Full time: the match graphic, then the player of the match, then the buttons. */
async function resultCard(lobby, summary, { matchId, avatar = null, images = true }) {
    const match = lobby.match, { winner } = match.result, potm = summary.potm, key = matchId || "live";
    const scores = match.innings.map(i => `${DOT[i.batting]} **${f.safe(teamName(lobby, i.batting), 30)}**  ${i.score}/${i.wickets} (${f.overs(i.balls)})`).join("\n");
    const main = images ? draw(() => render.resultImage(summary)) : null;
    let award = null;
    if (images) try { award = await render.potmImage(summary, avatar); } catch (error) { console.error("Could not draw the award:", error); }

    const e = embed(`${winner === "T" ? "🤝" : "🏆"} ${f.safe(match.result.text, 120)}`, main ? null : scores, winner === "T" ? C.gold : sideColor(winner))
        .setAuthor({ name: `MID WICKET  •  ${match.superOver ? "SUPER OVER" : "FULL TIME"}` });
    const embeds = [e], files = [];
    if (main) {
        e.setImage("attachment://result.png");
        files.push(png(main, "result.png", `${match.result.text}. ${match.innings.map((_, i) => inningsAlt(summary, i)).join(". ")}`));
    }
    if (award) {
        embeds.push(new EmbedBuilder().setColor(C.gold).setImage("attachment://player.png"));
        files.push(png(award, "player.png", `Player of the match: ${potmLine(lobby, potm).replace(/\*/g, "")}`));
    } else if (potm) e.addFields({ name: "⭐ Player of the match", value: potmLine(lobby, potm) });
    if (summary.practice) embeds.at(-1).setFooter({ text: "Practice game · excluded from ranked leaderboards" });

    const buttons = [
        ...(!lobby.cupId ? [button("rm", "Rematch", ButtonStyle.Success, { emoji: "🔁" })] : []),
        button(`sc:${key}:1`, "Scorecards", ButtonStyle.Secondary, { emoji: "📋" }),
        button(`sc:${key}:stats`, "Player stats", ButtonStyle.Secondary, { emoji: "📊" })
    ];
    if (winner === "T" && !match.result.forfeit && !lobby.cupId) buttons.unshift(button("so", "Super Over", ButtonStyle.Danger, { emoji: "⚡" }));
    return { content: potm && !findPlayer(lobby, potm.id).isBot ? `⭐ <@${potm.id}>` : "", embeds, files, components: [row(...buttons)] };
}

// ------------------------------------
// SCORECARD (works for live, finished and saved matches)
// ------------------------------------

function summarise(lobby) {
    const match = lobby.match;
    const players = {};
    for (const p of allPlayers(lobby)) players[p.id] = { name: p.name, isBot: p.isBot, role: p.role, side: teamOf(lobby, "A").includes(p) ? "A" : "B" };
    return {
        teams: { A: lobby.teamAName, B: lobby.teamBName }, players, overs: match.maxOvers, superOver: match.superOver || lobby.mode === "sprint", mode: lobby.mode, uid: lobby.id,
        live: !match.result, result: match.result?.text || null, winner: match.result?.winner || null,
        target: match.target, potm: match.result ? engine.playerOfMatch(lobby, match) : null, innings: match.innings
    };
}

const inningsAlt = (summary, i) => {
    const inn = summary.innings[i];
    return `${summary.teams[inn.batting]} ${inn.score}/${inn.wickets} in ${f.overs(inn.balls)} overs`;
};

/** page = "1", "2", "sum" (whole match) or "stats" (every player). */
function scorecard(summary, page, key, images = true) {
    page = String(page);
    if (key === "live" && summary.uid) key = "live-" + summary.uid;
    const pages = [
        ...summary.innings.map((inn, i) => [String(i + 1), f.clip(summary.teams[inn.batting], 24)]),
        ["sum", "Analysis"], ["stats", "Player stats"], ...(summary.deciders?.length ? [["so", "Super Over"]] : [])
    ];
    if (!pages.some(([id]) => id === page)) page = "1";
    const components = [row(...pages.map(([id, label]) =>
        button(`sc:${key}:${id}`, label, id === page ? ButtonStyle.Primary : ButtonStyle.Secondary, { disabled: id === page })))];
    if (page === "so") summary = summary.deciders.at(-1);
    const index = page === "2" ? 1 : 0;
    const image = images && draw(() => (page === "sum" || page === "so" ? render.resultImage(summary) : page === "stats" ? render.statsImage(summary) : render.inningsImage(summary, index)));
    if (!image) return { ...textPage(summary, index, page), components };

    const e = embed(null, null, page === "sum" || page === "stats" ? C.gold : sideColor(summary.innings[index].batting))
        .setAuthor({ name: `MID WICKET  •  SCORECARD${summary.superOver ? "  •  SUPER OVER" : ""}` })
        .setImage("attachment://scorecard.png");
    const alt = summary.innings.map((_, i) => inningsAlt(summary, i)).join(". ");
    return { embeds: [e], components, files: [png(image, "scorecard.png", `${summary.result ? `${summary.result}. ` : ""}${alt}`)] };
}

/** Used when images aren't available. */
function textPage(summary, index, page) {
    if (!["stats","sum","so"].includes(page)) return textScorecard(summary, index);
    const lines = summary.innings.map((inn,i) => {
        const recent = inn.worm.slice(-6);
        const last = inn.worm.at(-7)?.s || 0;
        return f.safe(inningsAlt(summary,i),80) + "\nLast " + recent.length + " balls · " +
            (inn.score - last) + " runs · " + recent.filter(x => x.w).length + " wickets";
    });
    const e = embed(page === "stats" ? "Player stats" : f.safe(summary.result || "Match analysis",120),lines.join("\n\n"))
        .setAuthor({ name: "MID WICKET  •  SCORECARD" });
    if (page === "stats") for (const side of ["A","B"]) {
        const rows = Object.entries(summary.players).filter(([,p]) => p.side === side).map(([id,p]) => {
            const s = engine.totalsFor(summary.innings, id);
            return f.safe(p.name,16) + " · " + s.runs + " (" + s.balls + ") · " + s.wickets + "-" + s.runsConceded +
                " (" + f.overs(s.ballsBowled) + ") · " + s.catches + " ct · " + s.drops + " drops";
        });
        e.addFields({ name: f.safe(summary.teams[side],30), value: f.joinWithin(rows, "\n", 1024) });
    }
    return { embeds: [e] };
}

function textScorecard(summary, index) {
    const inn = summary.innings[index];
    const who = id => summary.players[id]?.name || "Unknown";
    const atCrease = id => summary.live && inn === summary.innings.at(-1) && (id === inn.striker || id === inn.nonStriker);

    const batting = [`${f.cell("BATTER", 14)}${f.num("R", 4)}${f.num("B", 4)}${f.num("4s", 4)}${f.num("6s", 4)}`];
    const waiting = [];
    for (const id of [...inn.batted, ...inn.order.filter(x => !inn.batted.includes(x))]) {
        const st = inn.stats[id];
        if (!inn.batted.includes(id)) { waiting.push(who(id)); continue; }
        batting.push(`${f.cell(who(id) + (atCrease(id) ? "*" : ""), 14)}${f.num(st.runs, 4)}${f.num(st.balls, 4)}${f.num(st.fours, 4)}${f.num(st.sixes, 4)}`);
        batting.push(`  ${f.plain(st.dismissal || (atCrease(id) ? "batting" : "not out"), 30)}`);
    }
    const bowling = [`${f.cell("BOWLER", 13)}${f.num("O", 5)}${f.num("M", 3)}${f.num("R", 4)}${f.num("W", 3)}${f.num("Econ", 6)}`];
    for (const id of inn.bowlers) {
        const st = inn.stats[id];
        if (st.ballsBowled) bowling.push(`${f.cell(who(id), 13)}${f.num(f.overs(st.ballsBowled), 5)}${f.num(st.maidens, 3)}${f.num(st.runsConceded, 4)}${f.num(st.wickets, 3)}${f.num(f.economy(st.runsConceded, st.ballsBowled), 6)}`);
    }
    const fielding = Object.keys(summary.players)
        .filter(id => inn.stats[id].catches || inn.stats[id].drops)
        .map(id => `${f.safe(who(id), 16)} ${[inn.stats[id].catches && `${inn.stats[id].catches} caught`, inn.stats[id].drops && `${inn.stats[id].drops} dropped`].filter(Boolean).join(", ")}`);
    const fow = inn.fow.map(w => `**${w.score}/${w.wicket}** ${f.safe(who(w.batterId), 14)} (${w.over})`);

    const e = embed(`${f.safe(summary.teams[inn.batting], 30)}  ${inn.score}/${inn.wickets}  (${f.overs(inn.balls)})`,
        [
            summary.result ? `*${f.safe(summary.result, 120)}*` : null,
            "```", ...batting, "```",
            waiting.length ? `${summary.live ? "Yet to bat" : "Did not bat"}: ${f.joinWithin(waiting.map(n => f.safe(n, 16)), ", ", 400)}` : null,
            "```", ...bowling, "```"
        ].filter(Boolean).join("\n"), sideColor(inn.batting))
        .setAuthor({ name: `MID WICKET  •  SCORECARD${summary.superOver ? "  •  SUPER OVER" : ""}` });
    if (fow.length) e.addFields({ name: "Fall of wickets", value: f.joinWithin(fow, "  ·  ", 1024) });
    if (fielding.length) e.addFields({ name: "Fielding", value: f.joinWithin(fielding, "  ·  ", 1024) });

    return { embeds: [e] };
}

// ------------------------------------
// CAPTAIN PANEL
// ------------------------------------

function captainPanel(lobby, userId) {
    const inn = engine.cur(lobby.match);
    const components = [], lines = [];
    const add = (kind, ids, chosen, describe, heading) => {
        if (!ids.length) { lines.push(`${heading}: nobody left to choose.`); return; }
        lines.push(`${heading}: **${chosen ? name(lobby, chosen) : "automatic"}**`);
        components.push(row(new StringSelectMenuBuilder().setCustomId(`np:${kind}`).setPlaceholder(`Choose the ${heading.toLowerCase()}`)
            .addOptions(ids.slice(0, 25).map(id => ({
                label: f.clip(findPlayer(lobby, id).name, 90), value: id, description: describe(id), default: id === chosen
            })))));
    };
    const role = id => ROLE_INFO[findPlayer(lobby, id).role]?.name || "";
    if (captainOf(lobby, inn.batting) === userId) {
        add("bat", engine.availableBatters(inn), inn.nextBatter, id => `${role(id)}${inn.batted.includes(id) ? " · retired" : ""}`, "Next batter");
    }
    if (captainOf(lobby, inn.bowling) === userId) {
        add("bowl", inn.bowlers.filter(id => id !== inn.bowler), inn.nextBowler, id => {
            const st = inn.stats[id];
            return `${role(id)} · ${st.wickets}-${st.runsConceded} (${f.overs(st.ballsBowled)})`;
        }, "Next bowler");
    }
    return { embeds: [embed("👑 Captain's call", lines.join("\n"))], components };
}

// ------------------------------------
// STATS
// ------------------------------------

function statsCard(user, c) {
    if (!c) return { embeds: [embed(null, `**${f.safe(user.name)}** hasn't finished a match here yet. Try \`-quick\` for a fast game against bots.`)] };
    const avg = c.outs ? (c.runs / c.outs).toFixed(1) : c.runs ? `${c.runs}*` : "-";
    const form = c.form.map(m => ({ W: "🟢", L: "🔴", T: "⚪" }[m.outcome])).join(" ");
    const e = embed(f.safe(user.name), [
        `**${c.matches}** played  ·  **${c.wins}** won  ·  **${c.losses}** lost  ·  **${c.ties}** tied`,
        `Win rate **${Math.round(c.wins * 100 / c.matches)}%**  ·  Player of the match **${c.potm}**`,
        `Form (latest first)  ${form}`
    ].join("\n"))
        .setAuthor({ name: "MID WICKET  •  PLAYER STATS" })
        .addFields(
            {
                name: "🏏 Batting", inline: true,
                value: `Runs **${c.runs}**\nAverage **${avg}**\nStrike rate **${f.strikeRate(c.runs, c.balls)}**\nBest **${c.best ? `${c.best.runs}${c.best.out ? "" : "*"}` : "-"}**\n50s / 100s **${c.fifties} / ${c.hundreds}**\n4s / 6s **${c.fours} / ${c.sixes}**`
            },
            {
                name: "🎯 Bowling", inline: true,
                value: `Wickets **${c.wickets}**\nEconomy **${f.economy(c.runsConceded, c.ballsBowled)}**\nOvers **${f.overs(c.ballsBowled)}**\nBest **${c.bestBowling ? `${c.bestBowling.wickets}-${c.bestBowling.runs}` : "-"}**\n5-wicket hauls **${c.fives}**\nMaidens **${c.maidens}**`
            },
            { name: "🧤 Fielding", value: `Catches **${c.catches}**  ·  Dropped **${c.drops}**` }
        )
        .setFooter({ text: `${c.ranked} of ${c.matches} matches count for leaderboards` });
    e.addFields({name:"Form & achievements", value:"Win streak **" + c.streak + "**  ·  Bowling average **" +
        (c.wickets ? (c.runsConceded / c.wickets).toFixed(2) : "—") + "**\n" + (c.badges.join(" · ") || "Earn a match award to unlock your first badge.")});
    if (user.avatar) e.setThumbnail(user.avatar);
    return { embeds: [e] };
}

function leaderboardCard(metric, rows) {
    const def = LEADERBOARDS[metric], medal = ["🥇", "🥈", "🥉"];
    const lines = rows.map((r, i) => `${medal[i] || `\`${i + 1}.\``}  **${f.safe(r.name)}**  ·  ${def.format(r.score)}  ·  ${f.plural(r.matches, "match").replace("matchs", "matches")}`);
    const e = embed(def.label, lines.join("\n") || "Nobody has qualified yet. Leaderboards count matches with a real player on **both** sides.", C.gold)
        .setAuthor({ name: "MID WICKET  •  LEADERBOARD" });
    if (def.note) e.setFooter({ text: def.note });
    return {
        embeds: [e],
        components: [row(new StringSelectMenuBuilder().setCustomId("ld").setPlaceholder("Choose a leaderboard")
            .addOptions(Object.entries(LEADERBOARDS).map(([value, d]) => ({ label: d.label, value, default: value === metric }))))]
    };
}

function historyCard(matches) {
    if (!matches.length) return { embeds: [embed(null, "No finished matches here yet. Start one with `-c` or `-quick`.")] };
    return {
        embeds: [embed("Recent matches", matches.map(m =>
            `${f.relative(m.playedAt)}  ·  **${f.safe(m.teamA, 20)}** v **${f.safe(m.teamB, 20)}**  ·  ${f.plural(m.overs, "over")}\n${f.safe(m.result, 120)}`).join("\n\n"))
            .setAuthor({ name: "MID WICKET  •  HISTORY" })],
        components: [row(new StringSelectMenuBuilder().setCustomId("hs").setPlaceholder("Open a scorecard")
            .addOptions(matches.map(m => ({ label: f.clip(`${m.teamA} v ${m.teamB}`, 95), description: f.clip(m.result, 95), value: String(m.id) }))))]
    };
}

// Scope interactive controls to their own match, including ephemeral captain panels.
function scoped(lobby, payload) {
    for (const row of payload.components || []) for (const item of row.components) {
        const id = item.data.custom_id;
        if (id.startsWith("sc:")) {
            if (id.startsWith("sc:live:")) item.setCustomId(id.replace("sc:live:", "sc:live-" + lobby.id + ":"));
        } else {
            const turn = id.startsWith("ts:") ? "-" + lobby.toss.uid : id.startsWith("np:") ? "-" + engine.cur(lobby.match).number : "";
            item.setCustomId(id + "~" + lobby.id + turn);
        }
    }
    return payload;
}

module.exports = {
    embed, row, button, tag, name,
    lobbyCard: l => scoped(l, lobbyCard(l)), tossCard: l => scoped(l, tossCard(l)), matchCard: liveCard, wicketCard, dropGif, milestoneCard, noteCard,
    startCard, breakCard: (l,images) => scoped(l, breakCard(l,images)), resultCard: async (l,...args) => scoped(l, await resultCard(l,...args)),
    summarise, scorecard, captainPanel: (l,u) => scoped(l,captainPanel(l,u)), statsCard, leaderboardCard, historyCard
};
