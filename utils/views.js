const {EVENT,REQUEST}=require("./priority");
// Everything players see. Each function turns state into a Discord message payload.
const {
    ActionRowBuilder, UserSelectMenuBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder, AttachmentBuilder
} = require("discord.js");
const fs = require("node:fs");
const path = require("node:path");
const config = require("../config");
const rules=require("../systems/rules");
const engine = require("../systems/engine");
const { ROLE_INFO } = require("../systems/roleManager");
const { participants,participantSide,findPlayer:activePlayer, teamOf, teamName, teamCodes, captainOf, isAuto, other, allPlayers, catcherName } = require("../systems/players");
const { readiness } = require("../systems/lobbies");
const boards = require("./leaderboards");
const f = require("./format");
const { draw } = require("./graphics");
const avatars = require("./avatars");
const { fileName } = require("./encode");

/** Colours from config.js. */
const C = config.COLORS;
const sideColor = side => (side === "A" ? C.teamA : C.teamB);
const DOT = { A: "🔴", B: "🔵" };
const signature = require("./signature");
const buttonIcons = {
    "lb:join":"join", "lb:leave":"leave", "lb:start":"start", "lb:switch":"switch", "lb:captain":"cap", "lb:settings":"settings",
    "lb:fill":"bots", "ts:HEADS":"heads", "ts:TAILS":"tails", "ts:BAT":"willow", "ts:BOWL":"bowl",
    "mt:score":"score", "mt:captain":"cap", "mt:scout":"scout", "mt:history":"gloves", "np:break":"break", rm:"switch"
};
const button = (id, label, style = ButtonStyle.Secondary, extra = {}) => {
    const pick = id.startsWith("pk:");
    const icon = signature.icon(pick ? label : extra.icon || buttonIcons[id]);
    const b = new ButtonBuilder().setCustomId(id).setStyle(style);
    const iconOnly = ((pick || extra.iconOnly) && icon) || buttonIcons[id] === "cap";
    if (!iconOnly) b.setLabel(label);
    if (icon || extra.emoji) b.setEmoji(icon || extra.emoji);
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
// Completed overs and awards can reference someone who has since left the XI.
const findPlayer = (lobby,id) => activePlayer(lobby,id) || lobby.outgoing?.[id];
const name = (lobby, id) => f.safe(findPlayer(lobby, id)?.name || "Unknown", 20);
// CLI samples build cards inline. The running bot waits for off-thread images.
function withImage(image, build) {
    return image instanceof Promise ? image.then(build) : build(image);
}
/** Wraps an image buffer as a Discord attachment with alt text. */
const png = (buffer, name, description) => new AttachmentBuilder(buffer, { name, description: f.clip(description, 1000) });
/** Embed address of a drawn card attached under the same name. */
const link = (image, name) => "attachment://" + fileName(image, name);
/** Mentions people, names bots. */
const tag = p => (p.isBot ? `**${f.safe(p.name)}**` : `<@${p.id}>`);

// ------------------------------------
// LOBBY
// ------------------------------------

/** The lobby message: teams, toss and setup status, plus join and host controls. */
function lobbyCard(lobby, images = true) {
    const ready = readiness(lobby), codes = teamCodes(lobby);
    const teams = ["A","B"].map(side=>({
        side, code: codes[side], name: teamName(lobby,side),
        players: teamOf(lobby,side).map((p,i)=>({
            n:i+1+(side==="B"?lobby.teamA.length:0), name:p.name, isBot:p.isBot,
            roleKey:p.role, role:ROLE_INFO[p.role]?.name || "–", captain:p.id===captainOf(lobby,side)
        }))
    }));
    const duel = lobby.mode === "duel";
    const uneven = !duel && lobby.teamA.length !== lobby.teamB.length;
    const full = teams.every(t=>t.players.length===(duel?1:lobby.teamSize||config.MAX_TEAM));
    const joinable = !full || allPlayers(lobby).some(p=>p.filler);
    const status = lobby.started ? "IN PLAY" : ready.all ? "READY" : ready.teams && lobby.toss ? "TOSS" : joinable && !lobby.quick ? "OPEN" : "FULL";
    const toss = ready.toss ? codes[lobby.toss.winner]+" CHOSE TO "+lobby.toss.decision : lobby.toss ? "IN PROGRESS" : "PENDING";
    const next = lobby.started ? "Match in progress" : lobby.toss && !ready.toss ? "Waiting for the toss decision"
        : uneven && Math.max(lobby.teamA.length,lobby.teamB.length) >= config.MIN_TEAM ? "Balance the teams to continue"
        : ready.teams && !ready.sized ? "Fill both squads to "+lobby.teamSize+" players"
        : !ready.teams ? duel ? "Join to challenge the host" : ready.toss ? "Need "+(lobby.teamSize||config.MIN_TEAM)+" per side · Settings → Fill bots" : ""
        : !ready.overs ? "Choose overs in Settings"
        : !ready.toss ? "Host or captain, toss the coin"
        : lobby.quick ? "Starting match" : "Ready to start";
    const mode = lobby.mode || "classic";
    return withImage(images && draw("lobbyImage",[{mode,teams,overs:lobby.overs,toss,status,theme:lobby.theme}],lobby), image => {
        const marks=["A","B"].filter(s=>require("../systems/preparation").ready(lobby,s));
        const description = "Host <@"+lobby.hostId+">"+(lobby.started?"":" · Closes "+f.relative(lobby.expiresAt))
            +(lobby.teamSize&&!lobby.started?"\nTarget · "+lobby.teamSize+"v"+lobby.teamSize:"")
            +(marks.length?"\n✓ Ready · "+marks.map(s=>codes[s]).join(" · "):"");
        const classic=!duel && !lobby.quick && !lobby.started;
        const hint=classic && !ready.all && next ? "\n"+next : "";
        const e=embed(classic?"Match Lobby":next,description+hint,lobby.started ? C.muted : C.brand);
        const payload={content:"",embeds:[e],components:[],attachments:[],files:[]};
        if(image) {
            const alt=teams.map(t=>t.name+" ("+t.code+"): "+t.players.map(p=>
                p.n+" "+p.name+" "+p.role+(p.captain?" captain":"")+(p.isBot?" bot":"")).join(", ")).join(". ");
            e.setImage(link(image,"lobby"));
            payload.files=[png(image,fileName(image,"lobby"),mode+" lobby. Overs "+(lobby.overs || "not set")+". Toss "+toss+". "+alt)];
        } else {
            e.setAuthor({name:"MID WICKET  •  "+mode.toUpperCase()+" LOBBY"});
            for(const t of teams) e.addFields({
                name:f.safe(t.name,30)+" · "+t.code+" ("+t.players.length+")",
                value:t.players.map(p=>"`"+String(p.n).padStart(2)+"` "+p.role+" "+(p.isBot?"🤖 ":"")+f.safe(p.name,20)+(p.captain?" 👑":"")).join("\n") || "Open spot",
                inline:true
            });
            e.addFields({name:"Match setup",value:"Overs **"+(lobby.overs || "not set")+"**  ·  Toss **"+toss+"**"});
        }
        if(lobby.started || (lobby.quick && lobby.toss)) return payload;
        const action=ready.toss
            ? button("lb:start",duel?"Start duel":"Start",ButtonStyle.Success,{disabled:!ready.all,emoji:"▶️"})
            : button("lb:toss","Toss",ButtonStyle.Primary,{icon:"heads",emoji:"🪙",disabled:!ready.tossEligible||!ready.overs||!!lobby.toss});
        if(lobby.quick){ payload.components=[row(action)]; return payload; }
        const join=button("lb:join",duel?"Join duel":"Join",ButtonStyle.Success,{iconOnly:true,disabled:!joinable});
        const leave=button("lb:leave","Leave",ButtonStyle.Danger,{iconOnly:true});
        payload.components=duel?[row(join,leave),row(action)]:[
            row(join,button("lb:switch","Switch",ButtonStyle.Secondary,{iconOnly:true}),leave,button("lb:jersey","Role",ButtonStyle.Primary,{icon:"jersey",iconOnly:true})),
            row(button("lb:captain","Captain",ButtonStyle.Secondary,{emoji:"🧢"}),
                button("lb:settings","Settings",ButtonStyle.Secondary,{iconOnly:true}),action)
        ];
        return payload;
    });
}

// ------------------------------------
// TOSS
// ------------------------------------

/** GIF shown for the coin toss result. */
const coin = side => path.join(__dirname,"..","assets","gifs","mw-"+side.toLowerCase()+".gif");

/** One card per toss stage: call, choose innings, then the result. */
function tossCard(lobby, images = true) {
    const { stage, callerTeam, call, result, winner, decision } = lobby.toss;
    const caller = findPlayer(lobby, captainOf(lobby, callerTeam));
    const e = embed(null, null, C.gold).setAuthor({ name: "MID WICKET  •  THE TOSS" })
        .setFooter({text: f.plural(lobby.overs,"over") + "  •  " + lobby.teamA.length + " v " + lobby.teamB.length});

    if (stage === "CALL") {
        e.setTitle("🪙 Heads or tails?").setDescription(`${tag(caller)} calls it for **${f.safe(teamName(lobby, callerTeam), 30)}**.`);
        const files = [];
        if (images && !caller.isBot && process.env.CRICKET_TEXT_ONLY !== "1") {
            e.setImage("attachment://toss-call.png");
            files.push(png(path.join(__dirname,"../assets/brand/toss-call.png"),"toss-call.png","Heads shows the MW logo. Tails shows T."));
        }
        return {
            content: caller.isBot ? "" : `<@${caller.id}>`, embeds: [e],files,attachments:[],
            components: caller.isBot ? [] : [row(button("ts:HEADS", "Heads", ButtonStyle.Primary), button("ts:TAILS", "Tails", ButtonStyle.Primary))]
        };
    }
    const captain = findPlayer(lobby, captainOf(lobby, winner));
    e.setColor(sideColor(winner));
    const side = result === "HEADS" ? "Heads" : "Tails";
    e.setTitle(`🪙 It's ${side}!`).setImage("attachment://toss.gif");
    const image = { files: [new AttachmentBuilder(coin(side), { name: "toss.gif", description: "A coin being tossed" })], attachments: [] };
    const called = `${f.safe(caller.name)} called ${call === "HEADS" ? "heads" : "tails"}.`;

    if (stage === "DECIDE") {
        e.setDescription("**"+f.safe(teamName(lobby,winner),30)+"** won · "+tag(captain)+", choose your innings.");
        return {
            content: captain.isBot ? "" : `<@${captain.id}>`, embeds: [e], ...image,
            components: captain.isBot ? [] : [row(
                button("ts:BAT", "Bat first", ButtonStyle.Success),
                button("ts:BOWL", "Bowl first", ButtonStyle.Primary, { emoji: "🎯" })
            )]
        };
    }
    e.setImage(null).setTitle("🪙 "+side+" · "+f.safe(teamName(lobby,winner),30)+" won")
        .setDescription(called+" "+f.safe(teamName(lobby,winner),30)+" chose to "+decision.toLowerCase()+" first.").setFooter(null);
    return {content:"",embeds:[e],attachments:[],files:[],components:[]};
}

// ------------------------------------
// LIVE MATCH CARD
// ------------------------------------

const over = require("./over");

/** Which kind of innings this is, for the scoreboard heading. */
const label = lobby => {
    const match = lobby.match, inn = engine.cur(match);
    return match.challenge ? "CHASE" : lobby.mode === "duel" ? "DUEL"
        : match.superOver || lobby.mode === "sprint" ? "SUPER OVER" : inn.number === 1 ? "1ST INNINGS" : "2ND INNINGS";
};

/** The facts on the scoreboard, in the order they are drawn. The image and the text version both use this. */
function board(lobby, completed = null, pair = null) {
    const match = lobby.match, inn = engine.cur(match), ball = match.ball;
    const asking = kind => match.choice?.tasks.find(t => t.kind === kind && !t.done);
    const batter = (id, onStrike) => {
        const open = asking("openers") || asking("batter")?.replaces === id;
        const st = inn.stats[id];
        return { tag: onStrike ? "BAT" : "", on: onStrike, isBot: !open && findPlayer(lobby,id).isBot, name: open ? "Choosing…" : findPlayer(lobby, id).name, open: Boolean(open),
            big: open ? "" : String(st.runs), small: open ? "" : `off ${st.balls}` };
    };
    const bowlerId = completed?.bowlerId ?? inn.bowler;
    const bowler = inn.stats[bowlerId], choosingBowler = !completed && Boolean(asking("bowler"));
    const need = match.target === null ? null : Math.max(0, match.target - inn.score), left = match.maxOvers * 6 - inn.balls;
    const strip = completed || inn.over.marks.length ? over.current(inn) : null;
    const codes = teamCodes(lobby);
    return {
        theme:lobby.theme, completed:Boolean(completed), label: label(lobby), side: inn.batting, team: teamName(lobby, inn.batting),
        code: codes[inn.batting], opponentCode: codes[inn.bowling],
        opponent: teamName(lobby, inn.bowling), wide: config.WIDE_SCORE_STRIP,
        score: `${inn.score}/${inn.wickets}`, overs: f.overs(inn.balls), of: match.maxOvers,
        need: need === null ? null : `NEED ${need} FROM ${left} BALL${left === 1 ? "" : "S"}`,
        rate: f.economy(inn.score, inn.balls),
        rows: [
            batter(pair?.[0] ?? inn.striker, !completed),
            ...(inn.solo ? [] : [batter(pair?.[1] ?? inn.nonStriker, false)]),
            { tag: "BOWL", isBot: !choosingBowler && findPlayer(lobby,bowlerId).isBot, name: choosingBowler ? "Choosing…" : findPlayer(lobby, bowlerId).name, open: choosingBowler,
                big: choosingBowler ? "" : `${bowler.wickets}-${bowler.runsConceded}`, small: choosingBowler ? "" : `${f.overs(bowler.ballsBowled)} ov` }
        ],
        catchingBot: ball?.phase === "CATCH" && findPlayer(lobby,ball.fielderId).isBot,
        catching: ball?.phase === "CATCH" ? findPlayer(lobby, ball.fielderId).name : null,
        over: { title: strip?.last ? "LAST OVER" : "THIS OVER", marks: strip?.balls || [], total: strip?.total || "" }
    };
}

/** The scoreboard as one sentence, used as image alt text. */
const boardAlt = b => `${b.team} (${b.code}) vs ${b.opponent} (${b.opponentCode}), ${b.score} after ${b.overs} of ${b.of} overs. Run rate ${b.rate}. ${b.catching ? "Catch chance for " + b.catching + ". " : ""}${b.need ? `${b.need.toLowerCase()}. ` : ""}` +
    b.rows.map(r => `${r.name} ${r.big} ${r.small}`.trim()).join(", ") + (b.over.marks.length ? `. ${b.over.title.toLowerCase()}: ${b.over.marks.join(" ")}` : "");

// Capture the sixth ball before the engine advances to the chase or result.
function overCard(lobby, completed, pair, inningsEnd, images=true) {
    const inn = engine.cur(lobby.match);
    const b = board(lobby, completed, pair);
    if (inningsEnd) b.need = null;
    const title = b.code + " · End of over " + completed.number + " · " + b.over.total;
    const fallback = { embeds: [embed(title, f.safe(boardAlt(b), 900), sideColor(b.side))] };
    return withImage(images && draw("liveImage",[b,inn],null,EVENT), image => {
        if (!image) return fallback;
        return {
            embeds: [embed(title, null, sideColor(b.side)).setImage(link(image,"over"))],
            files: [png(image,fileName(image,"over"), boardAlt(b))], fallback
        };
    });
}

/** The card players tap. Falls back to text when images are unavailable. */
function liveCard(lobby, images = true) {
    const b = board(lobby), inn = engine.cur(lobby.match);
    const { content, status, components } = turn(lobby);
    const e = embed(null, null, b.catching ? C.gold : sideColor(b.side));
    const payload = { content, embeds: [e], components, attachments: [] };
    return withImage(images && draw("liveImage",[b,inn],inn), image => {
        if (image) {
            // Keep the score visible while the client fetches the updated strip.
            e.setDescription(status.replace(/^### ([^\n]+)/,(_,line)=>"### "+line+" · "+b.code+" "+b.score)).setImage(link(image,"live"));
            payload.files = [png(image,fileName(image,"live"), boardAlt(b))];
        } else {
            e.setTitle(`${b.code} vs ${b.opponentCode}  ·  ${f.safe(b.team, 30)}  ${b.score}  (${b.overs}/${b.of})`);
            e.setDescription([
                b.need && `**${b.need}**`,
                ...b.rows.map(r => `${r.tag === "BOWL" ? "🎯" : r.on ? "🏏" : "▫️"} **${f.safe(r.name, 20)}**  ${r.big} ${r.small}`),
                inn.over.marks.length ? over.inline(over.current(inn)) : null, "", status
            ].filter(v => v !== null && v !== false && v !== undefined).join("\n"));
        }
        return scoped(lobby, payload);
    });
}

/** What has to happen now: one bold line, who we're waiting for, and the controls. */
function turn(lobby) {
    const match = lobby.match, inn = engine.cur(match), ball = match.ball;
    const P = id => findPlayer(lobby, id);
    const people = ids => ids.map(P).filter(p => p && !isAuto(p)).map(p => `<@${p.id}>`).join(" ");
    const say = (heading, ...lines) => [`### ${heading}`, ...lines].filter(Boolean).join("\n");
    const state = (id, picked) => `${picked ? "✅" : "⏳"} **${name(lobby, id)}**`;
    const note = inn.note ? `⌛ ${f.clip(inn.note, 500)}` : null;
    const score = button("mt:score", "Score", ButtonStyle.Secondary, { emoji: "📋" });

    if (match.status === "PAUSED") return {
        content: "", components: [row(button("mt:resume", "Resume match", ButtonStyle.Success, { emoji: "▶️" }), score)],
        status: say("⏸️ Match paused", match.pauseReason || null, match.result || match.reconnectUntil ? null : `-# Closes after ${config.PAUSED_TIMEOUT_MS / 60000} minutes`)
    };
    if(match.backup)return {content:people(inn.bowlers.filter(id=>P(id))),status:say("Bowling backup",note),
        components:[row(button("mt:ready","I'm available",ButtonStyle.Success),score)]};
    if (match.choice) return choiceTurn(lobby, score, note);

    const tools = inn.solo ? [score] : [button("mt:captain", "Captain", ButtonStyle.Secondary, { emoji: "🧢" }), score];
    if(ball?.phase==="CATCH")tools.push(button("mt:history","History"));
    // The number buttons keep their place between balls, so nothing jumps around under your thumb.
    const pad = (key, disabled) => {
        const n = i => button(`pk:${key}:${i}`, String(i), ButtonStyle.Secondary, { disabled });
        return [row(n(0), ...tools, button("mt:scout","Scout")),row(n(1),n(2),n(3)),row(n(4),n(5),n(6))];
    };
    if (match.nextAt && !ball) {
        const seconds = Math.max(1, Math.ceil((match.nextAt - Date.now()) / 1000));
        return { content: people([inn.striker, inn.bowler]), status: say(`Next ball in ${seconds}s`, note), components: pad("next", true) };
    }
    if (!ball) return { content: "", status: say("Getting ready", note), components: [row(...tools)] };

    const waiting = ball.deadline && !ball.locked;
    if (ball.phase === "CATCH") return {
        content: people([inn.striker, ball.fielderId]),
        status: say(waiting ? "🧤 Catch! Pick 1 to "+(ball.options||3)+" · Fielder history" : "🧤 Catch!",
            `${state(inn.striker, ball.cBat !== null)}  ${state(ball.fielderId, ball.cField !== null)}`,
            `-# Same number = out${waiting ? `  ·  closes ${f.relative(ball.deadline)}` : ""}`),
        components: [...(waiting ? [row(...[1, 2, 3].slice(0,ball.options||3).map(n => button(`pk:${ball.id}C:${n}`, String(n), ButtonStyle.Success)))] : []), row(...tools)]
    };
    if (!waiting) return { content: people([inn.striker, inn.bowler]), status: say("Ball in play", note), components: [row(...tools)] };
    const hat=inn.stats[inn.bowler].streak===2;
    return {
        content: people([inn.striker, inn.bowler]),
        status: say(hat?"HAT-TRICK BALL · 0 vs 0 is out":"Pick a number", `${state(inn.striker, ball.bat !== null)}  ${state(inn.bowler, ball.bowl !== null)}`,
            `-# ${hat?"Bowling 0 unlocked":"Bowl 1–6"} · Closes ${f.relative(ball.deadline)}`, note),
        components: pad(`${ball.id}B`, false)
    };
}

/** Wording for each kind of captain decision. */
const CHOICES = {
    openers: { ask: "the openers", placeholder: "Choose two openers" },
    batter: { ask: "the next batter", placeholder: "Choose the next batter" },
    bowler: { ask: "the bowler", placeholder: "Choose the bowler" }
};

/** The live card while captains choose. Each captain only controls their own dropdown. */
function choiceTurn(lobby, score, note) {
    const { choice } = lobby.match, inn = engine.cur(lobby.match);
    const open = choice.tasks.filter(t => !t.done);
    const role = id => ROLE_INFO[findPlayer(lobby, id).role]?.name || "";
    const rows = open.map(t => {
        const auto = t.kind === "bowler" ? inn.bowler : t.kind === "batter" ? t.replaces : null;
        const describe = id => {
            const st = inn.stats[id];
            if (t.kind !== "bowler") return `${role(id)}${st.balls ? ` · ${st.runs} (${st.balls})` : ""}`;
            return `${role(id)} · ${rules.remaining(inn,id)} balls left${st.ballsBowled ? ` · ${st.wickets}-${st.runsConceded} (${f.overs(st.ballsBowled)})` : " · yet to bowl"}`;
        };
        const menu = new StringSelectMenuBuilder().setCustomId(`ch:${choice.id}:${t.kind}`)
            .setPlaceholder(CHOICES[t.kind].placeholder)
            .addOptions([...t.options].sort((a,b)=>t.kind==="bowler"?Number(b===auto)-Number(a===auto):0).slice(0,24).map(id => ({ label: (t.kind==="bowler"&&id===auto?"⭐ ":"")+(findPlayer(lobby,id).isBot?"◆ ":"")+f.clip(findPlayer(lobby, id).name, 90), value: id, ...signature.role(findPlayer(lobby,id).role), description: describe(id) })));
        // Discord needs one answer from "auto", but exactly two for openers.
        if (t.kind === "openers") menu.setMinValues(2).setMaxValues(2);
        else menu.addOptions({ label: "Choose for me", value: "auto", description: f.clip(`Suggested pick · ${findPlayer(lobby, auto).name}`, 90), ...signature.option("cap","🎲") });
        return row(menu);
    });
    return {
        content: [...new Set(open.map(t => t.captain))].map(id => `<@${id}>`).join(" "),
        status: [
            "### 👑 Captain's choice",
            choice.tasks.map(t => `${t.done ? "✅" : "⏳"} **${name(lobby, t.captain)}** picks ${CHOICES[t.kind].ask}`).join("\n"),
            `-# Picked for you ${f.relative(choice.deadline)}`, note
        ].filter(Boolean).join("\n"),
        components: [...rows, row(
            ...(open.some(t => t.kind === "openers") ? [button(`ch:${choice.id}:openers:auto`, "Usual openers", ButtonStyle.Secondary, { emoji: "🎲" })] : []), score
        )]
    };
}

// Your own wicket GIFs. Save a GIF into assets/gifs/ with one of these names and it's used from
// the next restart: caught.gif, keeper.gif (caught by the keeper), bowled.gif.
// They have to be files. A tenor.com/xxxx.gif link opens a web page, so Discord can't show it.
const GIFS = Object.fromEntries(["caught", "keeper", "bowled"].flatMap(kind => {
    const file = path.join(__dirname, "..", "assets", "gifs", `${kind}.gif`);
    return fs.existsSync(file) ? [[kind, file]] : [];
}));

/** Facts drawn on the wicket and retired banners. */
function batterBanner(lobby, inn, id, how) {
    const { runs, balls } = inn.stats[id];
    return {
        theme:lobby.theme, name: findPlayer(lobby,id).name, isBot: findPlayer(lobby,id).isBot, runs, balls, how, side: inn.batting,
        code: teamCodes(lobby)[inn.batting], team: teamName(lobby,inn.batting),
        rate: balls ? f.strikeRate(runs,balls) : "–"
    };
}

/** Every wicket gets a picture. It's drawn by the bot and attached, so there's no link to break. */
const chanceBall=n=>Math.floor((n-1)/6)+"."+((n-1)%6+1);
function mark(key,fallback){
    const e=signature.icon(String(key));
    return e?"<:"+e.name+":"+e.id+">":fallback;
}
function chanceLine(summary,c){
    const who=id=>{
        const p=summary.players[id];
        return p?(p.isBot?"◆ ":"")+f.safe(p.name,18)+(p.role==="wk"&&id===c.fielderId?" (wk)":""):"—";
    };
    const action=c.caught?"caught":c.miss==="fielder"?"missed":"dropped";
    const timeout=c.miss==="both"&&!c.caught;
    const detail=timeout?who(c.batterId)+" · Assigned "+who(c.fielderId):
        c.fielderId?who(c.fielderId)+" "+action+" "+who(c.batterId):"No fielder · "+who(c.batterId);
    const miss=c.miss?" · "+({batter:"Batter AFK",both:"Both AFK",fielder:"Fielder AFK"})[c.miss]:"";
    return "**"+chanceBall(c.ball)+"**  "+detail+miss+"\n"+mark(c.shot,c.shot)+" → "+
        (c.caught||timeout?"OUT":"+"+c.runs)+" · "+c.score+"/"+c.wickets+" · b "+who(c.bowlerId);
}
function dropCard(lobby,inn,c){
    const field=activePlayer(lobby,c.fielderId),batter=activePlayer(lobby,c.batterId);
    const heading=!field?"NO FIELDER":c.miss?"MISSED CHANCE · AFK":"DROPPED";
    const who=field?(field.isBot?"◆ ":"")+f.safe(catcherName(field),28)+(c.miss?" missed ":" dropped "):"";
    const body=who+"**"+f.safe(batter.name)+" "+c.batterRuns+"* ("+c.balls+")**\n"+
        mark(c.shot,c.shot)+" → **+"+c.runs+"** · "+teamCodes(lobby)[inn.batting]+" **"+c.score+"/"+c.wickets+
        "** · b "+f.safe(activePlayer(lobby,c.bowlerId).name);
    return {embeds:[embed(heading+" · "+chanceBall(c.ball),mark("gloves","🧤")+" "+body,0xffaa36)]};
}
function fielding(summary,key,index,start=0){
    const inn=summary.innings[index],events=inn.chances||[];
    const taken=events.filter(c=>c.caught).length;
    const runs=events.reduce((n,c)=>n+c.runs,0);
    const timeouts=events.filter(c=>c.miss==="both"&&!c.caught).length;
    const attempts=events.length-timeouts;
    const rate=attempts?(100*taken/attempts).toFixed(1)+"%":"—";
    const lines=["**"+taken+" caught** · "+(attempts-taken)+" dropped · "+rate+(timeouts?" · "+timeouts+" AFK out":""),
        events.length+" chances · "+runs+" runs from drops","",
        ...events.slice(start,start+5).map(c=>chanceLine(summary,c))];
    if(!events.length)lines.push(inn.chances?"No chances yet.":"Catch history unavailable for this innings.");
    const card=embed(f.safe(summary.teams[inn.bowling])+" · Fielding",lines.join("\n"),sideColor(inn.bowling))
        .setAuthor({name:"MID WICKET  •  SCORECARD"})
        .setFooter({text:"Innings "+(index+1)+" · Page "+(start/5+1)+" of "+Math.max(1,Math.ceil(events.length/5))});
    const link=(page,label,off=false)=>button("sc:"+key+":"+page,label,ButtonStyle.Secondary,{disabled:off});
    const nav=[link("sum","Analysis")];
    if(summary.innings.length>1)nav.push(link("field"+(1-index)+"-0","Innings "+(2-index)));
    const components=[row(...nav)];
    if(events.length>5)components.push(row(link("field"+index+"-"+Math.max(0,start-5),"Previous",!start),
        link("field"+index+"-"+(start+5),"Next",start+5>=events.length)));
    return {embeds:[card],components,files:[],attachments:[]};
}

function wicketCard(lobby, inn, wicket, avatar = null, images=true) {
    const st = inn.stats[wicket.batterId], batter = findPlayer(lobby, wicket.batterId);
    const fielder = findPlayer(lobby, wicket.fielderId), bowler = findPlayer(lobby, wicket.bowlerId);
    const how = wicket.how==="AFK" ? wicket.text : [
        fielder && `Caught by ${catcherName(fielder)}`,
        bowler && `Bowled by ${bowler.name}`
    ].filter(Boolean).join(" · ") || (wicket.how==="Retired out"?"Retired out (AFK)":"Timed out");
    const facts = batterBanner(lobby,inn,wicket.batterId,how);
    facts.creditBot = (fielder || bowler)?.isBot;
    if (fielder && bowler) facts.catchCredit = { fielder: fielder.name, keeper: fielder.role === "wk", bowler: bowler.name, fielderBot: fielder.isBot, bowlerBot: bowler.isBot };
    const score = `${wicket.score}/${wicket.wicket}`;
    facts.score=score;
    facts.over=wicket.over;
    const text = embed(`☝️ OUT!  ${f.safe(batter.name)}  ${st.runs} (${st.balls})`, `**${f.safe(how, 120)}**\n${f.safe(facts.team, 30)} **${score}** · SR ${facts.rate}`, C.wicket);
    return withImage(images && withImage(avatar, bytes => draw("wicketImage",[facts,bytes])), image => {
        if (!image) {
            const backup = path.join(__dirname,"..","assets","timeline","mw_ball_wicket.png");
            if (!images || process.env.CRICKET_TEXT_ONLY === "1" || !fs.existsSync(backup)) return { embeds:[text] };
            const card = EmbedBuilder.from(text).setThumbnail("attachment://out.png");
            return { embeds:[card], files:[png(backup,"out.png","Wicket")], fallback:{embeds:[text]} };
        }
        const files = [png(image,fileName(image,"wicket"), `Out! ${batter.name} ${st.runs} off ${st.balls}. ${how}. ${facts.team} ${score}. Strike rate ${facts.rate}`)];
        const embeds = [new EmbedBuilder().setColor(C.wicket).setImage(link(image,"wicket"))];
        if(wicket.how==="AFK"){
            embeds[0].setTitle("OUT · "+chanceBall(inn.balls)+" · "+score+" · Both AFK");
        } else if(fielder){
            const c=inn.chances?.at(-1);
            const afk=c?.miss==="both"?" · Both AFK":c?.miss==="batter"?" · Batter AFK":"";
            embeds[0].setTitle("CAUGHT · "+chanceBall(inn.balls)+" · "+score+afk);
        }
        const gif = GIFS[fielder ? (fielder.role === "wk" && GIFS.keeper ? "keeper" : "caught") : bowler ? "bowled" : ""];
        if (gif) {
            embeds.push(new EmbedBuilder().setColor(C.wicket).setImage("attachment://moment.gif"));
            files.push(new AttachmentBuilder(gif, { name: "moment.gif", description: how }));
        }
        return { embeds, files, fallback: { embeds: [text] } };
    });
}

/** Fifties, hundreds, hat-tricks and five-wicket hauls. */
function milestoneCard(lobby, inn, m) {
    const who = `**${name(lobby, m.playerId)}**`, st = inn.stats[m.playerId];
    const text = {
        BAT: () => [`⭐ ${m.mark} up!`, `${who}  ${st.runs} off ${st.balls}`],
        HATTRICK: () => ["🎩 Hat-trick!", who],
        FIVE: () => ["🔥 Five wickets!", `${who}  ${st.wickets}-${st.runsConceded}`]
    }[m.type]();
    return { embeds: [embed(...text, C.gold)] };
}

/** AFK notices. A retired batter also gets a banner. */
function noteCard(notes, lobby, inn, avatar = null, images=true) {
    const retired = notes.find(n => n.kind === "RETIRED");
    const body = notes.map(n => f.safe(n.text,200)).join("\n");
    const fallback = { embeds: [embed("⌛ Out of time",body,C.gold)] };
    if (!retired) return fallback;
    const facts = batterBanner(lobby,inn,retired.id,"Retired");
    return withImage(images && withImage(avatar, bytes => draw("wicketImage",[facts,bytes])), image => {
        if (!image) return fallback;
        const alt = facts.name+" retired on "+facts.runs+" off "+facts.balls+". Strike rate "+facts.rate;
        return {
            embeds: [embed(null,body,C.gold).setImage(link(image,"retired"))],
            files: [png(image,fileName(image,"retired"),alt)], fallback
        };
    });
}

/** Announces who bats first and the rule for this mode. */
function startCard(lobby) {
    const match = lobby.match, inn = engine.cur(match);
    const title = match.challenge ? "🎯 Chase " + match.target + " in " + f.plural(match.maxOvers, "over") : inn.solo ? "⚔️ Duel · one wicket each" : match.superOver || lobby.mode === "sprint" ? "⚡ Super Over!" : `🏏 Match on!  ${f.plural(match.maxOvers, "over")} a side`;
    const rule = inn.solo ? "Same number = out." : match.superOver || lobby.mode === "sprint" ? "Two wickets and you're all out." : "Different numbers score runs. The same number is a wicket chance.";
    return { embeds: [embed(title, `**${f.safe(teamName(lobby, inn.batting), 30)}** bat first\n-# ${rule}`, sideColor(inn.batting))] };
}

/** One innings in a single message: the batting card, then the bowling card. The text version holds both too. */
function inningsCard(summary, index, images = true) {
    const inn = summary.innings[index], text = () => textScorecard(summary, index);
    // Ask for both before waiting, so two workers can draw them together.
    const cards = ["inningsImage", "bowlingImage"].map(method => images && draw(method, [summary, index]));
    return withImage(cards[0], batting => withImage(cards[1], bowling => {
        if (!batting || !bowling) return text();
        return {
            embeds: [
                embed(null, null, sideColor(inn.batting)).setImage(link(batting,"innings")),
                embed(null, null, sideColor(inn.bowling)).setImage(link(bowling,"bowling"))
            ],
            files: [png(batting,fileName(batting,"innings"), inningsAlt(summary, index)), png(bowling,fileName(bowling,"bowling"), bowlingAlt(summary, index))],
            fallback: text()
        };
    }));
}

/**
 * The end-of-innings message. It shows batting and bowling together, with Analysis one tap away.
 * Any other page name, such as "bat" or "bowl" on older messages, opens the full scorecard.
 */
function inningsPanel(lobby,index,page="full",images=true){
    const summary=summarise(lobby),inn=summary.innings[index],analysis=page==="analysis";
    const title=index===0 && lobby.match.innings[1] && lobby.match.target
        ? safeTitle(lobby,lobby.match.innings[1].batting)
        : "Innings "+(index+1)+" · "+f.safe(summary.teams[inn.batting],30);
    const control=(id,label,icon,on)=>button("innings:"+lobby.id+":"+index+":"+id,label,
        on?ButtonStyle.Primary:ButtonStyle.Secondary,{disabled:on,icon});
    const components=[row(control("full","Scorecard","score",!analysis),control("analysis","Analysis","stats",analysis))];
    if(analysis)components.push(row(button("sc:live-"+lobby.id+":field"+index+"-0","Fielding",ButtonStyle.Secondary,{icon:"gloves"})));
    const finish=({embeds,files=[]})=>{
        // Images carry the title on the first card. Text pages already have their own heading.
        if(files.length)embeds[0].setTitle(title);
        else embeds=[embed(title),...embeds];
        return {components,attachments:[],files,embeds};
    };
    if(!analysis)return withImage(inningsCard(summary,index,images),finish);
    return withImage(images&&draw("resultImage",[summary,{chart:true}]),image=>finish(image?{
        embeds:[embed(null,null,sideColor(inn.batting)).setImage(link(image,"analysis"))],
        files:[png(image,fileName(image,"analysis"),inningsAlt(summary,index))]
    }:textPage(summary,index,"sum")));
}
/** "Team need X from Y overs" headline for the chase. */
function safeTitle(lobby,side){
    return f.safe(teamName(lobby,side),30)+" need "+lobby.match.target+" from "+f.plural(lobby.match.maxOvers,"over");
}
function breakCard(lobby,images=true){return inningsPanel(lobby,0,"full",images)}

/** One-line summary of the Player of the Match figures. */
const potmLine = (lobby, { id, stats: st }) => {
    const batted = lobby.match.innings.some(i => i.batted.includes(id));
    return [`**${name(lobby, id)}**`, batted && `${st.runs} (${st.balls})`, st.ballsBowled && `${st.wickets}-${st.runsConceded}`,
        st.catches && f.plural(st.catches, "catch").replace("catchs", "catches")].filter(Boolean).join("  ·  ");
};

/** Full time: the match graphic, then the player of the match, then the buttons. */
async function resultCard(lobby, summary, { matchId, avatar = null, images = true, mainImage }) {
    const match = lobby.match, { winner } = match.result, potm = summary.potm, key = matchId || "live";
    const scores = match.innings.map(i => `${DOT[i.batting]} **${f.safe(teamName(lobby, i.batting), 30)}**  ${i.score}/${i.wickets} (${f.overs(i.balls)})`).join("\n");
    const [main,award] = images ? await Promise.all([
        mainImage ?? draw("resultImage",[summary]), Promise.resolve(avatar).then(bytes=>draw("potmImage",[summary,bytes]))
    ]) : [];

    const e = embed(`${winner === "T" ? "🤝" : "🏆"} ${f.safe(match.result.text, 120)}`, main ? null : scores, winner === "T" ? C.gold : sideColor(winner))
        .setAuthor({ name: `MID WICKET  •  ${match.superOver ? "SUPER OVER" : "FULL TIME"}` });
    const embeds = [e], files = [];
    if (main) {
        e.setImage(link(main,"result"));
        files.push(png(main,fileName(main,"result"), `${match.result.text}. ${match.innings.map((_, i) => inningsAlt(summary, i)).join(". ")}`));
    }
    if (award) {
        embeds.push(new EmbedBuilder().setColor(C.gold).setImage(link(award,"player")));
        files.push(png(award,fileName(award,"player"), `Player of the match: ${potmLine(lobby, potm).replace(/\*/g, "")}`));
    } else if (potm) e.addFields({ name: "⭐ Player of the match", value: potmLine(lobby, potm) });
    if (summary.practice) embeds.at(-1).setFooter({ text: "Practice game · excluded from ranked leaderboards" });

    const buttons = [
        button(`sc:${key}:1`, "Score", ButtonStyle.Secondary, {icon:"score"}),
        button(`sc:${key}:stats`, "Stats", ButtonStyle.Secondary, {icon:"stats"})
    ];
    const decider=winner==="T" && !match.result.forfeit && !lobby.cupId;
    return { content: potm && !findPlayer(lobby, potm.id).isBot ? `⭐ <@${potm.id}>` : "", embeds, files, components: [...(decider?[row(button("so","Super Over",ButtonStyle.Danger,{emoji:"⚡"}))]:[]),row(...buttons)] };
}

// ------------------------------------
// SCORECARD (works for live, finished and saved matches)
// ------------------------------------

/** Flattens a lobby into a plain object. This is also what gets saved to the database. */
function summarise(lobby) {
    const match = lobby.match;
    const players = {};
    for (const p of participants(lobby)) players[p.id] = { name: p.name, isBot: p.isBot, role: p.role, side:participantSide(lobby,p.id) };
    return {
        theme:lobby.theme, teams: { A: lobby.teamAName, B: lobby.teamBName }, codes: teamCodes(lobby), players, overs: match.maxOvers, superOver: match.superOver || lobby.mode === "sprint", mode: lobby.mode, uid: lobby.id,
        live: !match.result, result: match.result?.text || null, winner: match.result?.winner || null,
        target: match.target, potm: match.result ? engine.playerOfMatch(lobby, match) : null, innings: match.innings
    };
}

/** Alt text for an innings image. */
const inningsAlt = (summary, i) => {
    const inn = summary.innings[i];
    return `${summary.teams[inn.batting]} ${inn.score}/${inn.wickets} in ${f.overs(inn.balls)} overs`;
};

/** Alt text for a bowling image. */
const bowlingAlt = (summary, i) => {
    const inn = summary.innings[i];
    const figures = inn.bowlers.filter(id => inn.stats[id].ballsBowled).map(id => {
        const st = inn.stats[id];
        return `${summary.players[id].name} ${st.wickets}-${st.runsConceded} in ${f.overs(st.ballsBowled)} overs`;
    });
    return `${inningsAlt(summary, i)}. ${figures.join(". ")}`;
};

/** Numbered innings pages have a matching bowling page (b1 or b2). */
function scorecard(summary, page, key, images = true) {
    page = String(page);
    if (key === "live" && summary.uid) key = "live-" + summary.uid;
    const codes = summary.codes || teamCodes({teamAName:summary.teams.A, teamBName:summary.teams.B});
    const field=/^field([01])-(\d+)$/.exec(page);
    if(field && summary.innings[field[1]])return fielding(summary,key,+field[1],+field[2]);
    // Group by side while preserving the innings number in each page ID.
    const teamRows = ["A","B"].map(side => {
        const bat = summary.innings.findIndex(inn => inn.batting === side);
        const bowl = summary.innings.findIndex(inn => inn.bowling === side);
        const links = [];
        if (bat >= 0) links.push([String(bat+1), codes[side]+" batting","willow"]);
        if (bowl >= 0) links.push(["b"+(bowl+1), codes[side]+" bowling","bowl"]);
        return links;
    }).filter(links => links.length);
    const pages = [
        ...(summary.deciders?.length ? [["sum","Analysis"],["stats","Stats"],["so","Super Over"]] :
            [["sum","Analysis","stats"],["stats","Player stats","score"]])
    ];
    const groups = [...teamRows, pages];
    if (!groups.flat().some(([id]) => id === page)) page = "1";
    const components = groups.map(group => row(...group.map(([id, label, icon]) =>
        button(`sc:${key}:${id}`, label, id === page ? ButtonStyle.Primary : ButtonStyle.Secondary, { icon, disabled: id === page }))));
    if(page==="sum")components.push(row(button("sc:"+key+":field"+(summary.innings.length-1)+"-0","Fielding",ButtonStyle.Secondary,{icon:"gloves"})));
    if (page === "so") summary = {...summary.deciders.at(-1),theme:summary.theme};
    const index = page.endsWith("2") ? 1 : 0;
    const bowling = page.startsWith("b");
    const method = page==="sum" || page==="so" ? "resultImage" : page==="stats" ? "statsImage" : bowling ? "bowlingImage" : "inningsImage";
    const args = method==="resultImage" ? [summary,{chart:true}] : [summary,index];
    return withImage(images && draw(method,args,null,REQUEST), image => {
        if (!image) return { ...textPage(summary, index, page), components };

        const inn = summary.innings[index];
        const e = embed(null, null, page === "sum" || page === "stats" ? C.gold : sideColor(bowling ? inn.bowling : inn.batting))
            .setAuthor({ name: `MID WICKET  •  SCORECARD${summary.superOver ? "  •  SUPER OVER" : ""}` })
            .setImage(link(image,"scorecard"));
        let alt = summary.innings.map((_, i) => inningsAlt(summary, i)).join(". ");
        if (bowling) alt = bowlingAlt(summary, index);
        return { embeds: [e], components, files: [png(image,fileName(image,"scorecard"), `${summary.result ? `${summary.result}. ` : ""}${alt}`)] };
    });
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

/** Full batting and bowling tables as monospace text. */
function textScorecard(summary, index) {
    const inn = summary.innings[index];
    const who = id => summary.players[id]?.name || "Unknown";
    const atCrease = id => summary.live && inn === summary.innings.at(-1) && (id === inn.striker || id === inn.nonStriker);

    const batting = [`${f.cell("BATTER", 14)}${f.num("R", 4)}${f.num("B", 4)}`];
    const waiting = [];
    for (const id of [...inn.batted, ...inn.order.filter(x => !inn.batted.includes(x))]) {
        const st = inn.stats[id];
        if (!inn.batted.includes(id)) { waiting.push(who(id)); continue; }
        batting.push(`${f.cell(who(id) + (atCrease(id) ? "*" : ""), 14)}${f.num(st.runs, 4)}${f.num(st.balls, 4)}`);
        batting.push(`  ${f.plain(st.dismissal || (atCrease(id) ? "batting" : "not out"), 30)}`);
    }
    const bowling = [`${f.cell("BOWLER", 12)}${f.num("O", 5)}${f.num("R", 4)}${f.num("W", 3)}${f.num("ECON", 6)}`];
    for (const id of inn.bowlers) {
        const st = inn.stats[id];
        if (st.ballsBowled) bowling.push(`${f.cell(who(id), 12)}${f.num(f.overs(st.ballsBowled), 5)}${f.num(st.runsConceded, 4)}${f.num(st.wickets, 3)}${f.num((st.runsConceded*6/st.ballsBowled).toFixed(2),6)}`);
    }
    const fielding = Object.keys(summary.players)
        .filter(id => inn.stats[id]?.catches || inn.stats[id]?.drops)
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

function readyUp(player, kind) {
    return {
        content: kind === "bat"
            ? `🏏 ${tag(player)}, you're batting next. Get ready!`
            : `🎯 ${tag(player)}, you're bowling the next over. Get ready!`,
        allowedMentions: {parse:[], users:[player.id]}
    };
}

/** Private menus for nominations, substitutions and the break. */
function captainPanel(lobby, userId, outgoing) {
    const inn = engine.cur(lobby.match);
    const components = [], lines = [];
    const add = (kind, ids, chosen, describe, heading) => {
        if (!ids.length) { lines.push(`${heading}: nobody left to choose.`); return; }
        lines.push(`${heading}: **${chosen ? name(lobby, chosen) : "automatic"}**`);
        components.push(row(new StringSelectMenuBuilder().setCustomId(`np:${kind}`).setPlaceholder(`Choose the ${heading.toLowerCase()}`)
            .addOptions(ids.slice(0, 25).map(id => ({
                label: f.clip(findPlayer(lobby, id).name, 90), value: id, ...signature.role(findPlayer(lobby,id).role), description: describe(id), default: id === chosen
            })))));
    };
    const role = id => ROLE_INFO[findPlayer(lobby, id).role]?.name || "";
    if (captainOf(lobby, inn.batting) === userId) {
        add("bat", engine.availableBatters(inn), inn.nextBatter, id => `${role(id)}${inn.batted.includes(id) ? " · retired" : ""}`, "Next batter");
    }
    if (captainOf(lobby, inn.bowling) === userId) {
        add("bowl", engine.availableBowlers(inn), inn.nextBowler, id => {
            const st = inn.stats[id];
            return `${role(id)} · ${rules.remaining(inn,id)} balls left · ${st.wickets}-${st.runsConceded} (${f.overs(st.ballsBowled)})`;
        }, "Next bowler");
    }
    const side=captainOf(lobby,inn.batting)===userId?inn.batting:inn.bowling;
    if(!lobby.match.superOver&&!inn.solo){
        const humans=teamOf(lobby,side).filter(p=>!p.isBot);
        if(humans.length)components.push(row(new StringSelectMenuBuilder().setCustomId("np:subout")
            .setPlaceholder("Substitute · outgoing player").addOptions(humans.map(p=>({label:p.name,value:p.id,...signature.role(p.role),description:ROLE_INFO[p.role].name,default:p.id===outgoing})))));
        if(outgoing)components.push(row(new UserSelectMenuBuilder().setCustomId("np:subin:"+outgoing).setPlaceholder("Invite a human replacement")));
    }
    components.push(row(button("np:break","60s break")));
    return { embeds: [embed("👑 Captain's call", lines.join("\n"))], components };
}

// ------------------------------------
// STATS
// ------------------------------------

/** A short timeout, so a slow download can't stall a profile. */
const profileAvatar = url => url ? avatars.get(url,1000) : null;

const profile=require("./profile");
/** The -stats profile: scope buttons plus the category menu. */
async function statsCard(user,c,scope="all",images=true,page="overview") {
    if(!Object.hasOwn(profile.topics,page))page="overview";
    const labels={all:"All matches",ranked:"Ranked",practice:"Practice"};
    const components=[row(...Object.entries(labels).map(([id,label])=>
        button("profile:"+user.id+":"+id+":"+page,label,scope===id?ButtonStyle.Primary:ButtonStyle.Secondary,{disabled:scope===id})))];
    const author={name:user.name,...(user.avatar?{iconURL:user.avatar}:{})};
    const e=embed(null,null,C.brand).setAuthor(author);
    const payload={embeds:[e],components,attachments:[],files:[]};
    if(!c) {
        e.setTitle(labels[scope]+" · No games yet");
        e.setDescription(scope==="ranked" ? "Finish a match with a human on both sides to earn ranked stats."
            : "Play a match with `"+(user.prefix||"-")+"quick` to start a practice record.");
        return payload;
    }
    components.push(row(new StringSelectMenuBuilder().setCustomId("profile:"+user.id+":"+scope)
        .setPlaceholder("Choose a stats category").addOptions(Object.entries(profile.topics)
            .map(([value,label])=>({value,label,...(value==="shots"?signature.option("willow"):signature.topic(value)),default:value===page})))));
    if(page!=="overview"){
        profile.detail(e,page,c,labels[scope]);
        if(!images)return payload;
        const portrait=await profileAvatar(user.avatar);
        return withImage(draw("profileImage",[user,c,scope,portrait,page]),image=>{
            if(image){
                const alt=[e.data.title,e.data.description,...(e.data.fields||[]).map(v=>v.name+" "+v.value),e.data.footer?.text].filter(Boolean).join("\n");
                const card=embed(profile.topics[page]).setAuthor(author).setImage(link(image,"profile"));
                // The chart shows three server seasons. Keep older personal caps accessible.
                if(page==="hall" && c.detail.years?.length){
                    const honours=e.data.fields.find(f=>f.name==="Personal season honours");
                    if(honours)card.addFields(honours);
                }
                payload.embeds=[card];
                payload.files=[png(image,fileName(image,"profile"),alt)];
            }
            return payload;
        });
    }
    const record="Played "+c.matches+" · Won "+c.wins+" · Lost "+c.losses+" · Tied "+c.ties+" · Win rate "+Math.round(100*c.wins/c.matches)+"%";
    const form=c.form.map(m=>m.outcome).join("  ");
    const sections=f.careerFigures(c).map(s=>({
        name:s.title+" · "+s.value+" "+s.metric.toLowerCase(), inline:true,
        value:s.rows.map(([label,value])=>label+" **"+String(value).replace("*"," not out")+"**").join("\n")
    }));
    const fielding="Catches "+c.catches+" · Drops "+c.drops+" · Win streak "+c.streak+" · Player of the Match "+c.potm;
    const ranks=c.careerRank && ["All-time overall","Batting","Bowling","Fielding","All-rounder"].map((label,i)=>{
        const n=[c.careerRank.rank,c.careerRank.batRank,c.careerRank.bowlRank,c.careerRank.fieldRank,c.careerRank.alrRank][i];
        return label+" "+(n?"#"+n:"provisional");
    }).join("  ·  ");
    const footer=[ranks,scope==="all" && c.ranked+" of "+c.matches+" ranked", c.badges.join("  ·  ")].filter(Boolean);
    if(footer.length) e.setFooter({text:footer.join("\n")});
    const text=[labels[scope],record,"Form (latest first)  "+form,...sections.map(s=>s.name+"\n"+s.value.replaceAll("*","")),fielding].join("\n");
    const portrait=images ? await profileAvatar(user.avatar) : null;
    return withImage(images && draw("profileImage",[user,c,scope,portrait]), image=>{
        if(image) {
            e.setImage(link(image,"profile"));
            payload.files=[png(image,fileName(image,"profile"),text)];
        } else {
            e.setTitle(labels[scope]).setDescription(record+"\nForm (latest first)  "+form)
                .addFields(...sections,{name:"Fielding & awards",value:fielding});
        }
        return payload;
    });
}

/** A leaderboard with its section and metric menus. */
function leaderboardCard(metric,results,images=true) {
    const data=boards.display(metric,results);
    const [section,group]=Object.entries(boards.groups).find(([,g])=>g.keys.includes(metric));
    const menu=(id,placeholder,options)=>row(new StringSelectMenuBuilder().setCustomId(id)
        .setPlaceholder(placeholder).addOptions(options));
    const components=[
        menu("ldsection","Choose a section",Object.entries(boards.groups).map(([value,g])=>({value,label:g.label,...signature.topic(value),default:g===group}))),
        menu("ld","Choose a leaderboard",group.keys.map(value=>({value,label:boards.metrics[value].label,...signature.topic(section),default:value===metric})))
    ];
    const lines=data.rows.map(r=>"#"+r.rank+"  **"+f.safe(r.name)+"**  ·  "+r.value+"  ·  "+r.matches+(r.matches===1?" game":" games")).join("\n");
    const e=embed(data.title,null,C.gold).setAuthor({name:"MID WICKET  •  "+data.period});
    return withImage(images && lines && draw("leaderboardImage",[data]),image=>{
        if(image)e.setImage(link(image,"leaders"));
        else {
            e.setDescription(lines||"Nobody has qualified yet. Only ranked games count.");
            if(data.note)e.setFooter({text:data.note});
        }
        return {embeds:[e],components,attachments:[],files:image?[png(image,fileName(image,"leaders"),lines)]:[]};
    });
}

/** The -history list with a menu to open each scorecard. */
function historyCard(matches,prefix="-") {
    if (!matches.length) return { embeds: [embed(null, "No finished matches here yet. Start one with `"+prefix+"c` or `"+prefix+"quick`.")] };
    return {
        embeds: [embed("Recent matches", matches.map(m =>
            `${f.relative(m.playedAt)}  ·  **${f.safe(m.teamA, 20)}** v **${f.safe(m.teamB, 20)}**  ·  ${f.plural(m.overs, "over")}\n${f.safe(m.result, 120)}`).join("\n\n"))
            .setAuthor({ name: "MID WICKET  •  HISTORY" })],
        components: [row(new StringSelectMenuBuilder().setCustomId("hs").setPlaceholder("Open a scorecard")
            .addOptions(matches.map(m => ({ ...signature.option("score"), label: f.clip(`${m.teamA} v ${m.teamB}`, 95), description: f.clip(m.result, 95), value: String(m.id) }))))]
    };
}

// Scope interactive controls to their own match, including ephemeral captain panels.
function scoped(lobby, payload) {
    if (payload instanceof Promise) return payload.then(card => scoped(lobby,card));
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

/** Cards that have controls are wrapped in scoped() so old buttons can't act on a new game. */
module.exports = {
    embed, row, button, tag, name, readyUp,
    lobbyCard: (l,images) => scoped(l, lobbyCard(l,images)), tossCard: (l,images) => scoped(l, tossCard(l,images)), matchCard: liveCard, overCard, wicketCard, milestoneCard, noteCard,
    startCard, inningsCard, breakCard, inningsPanel, resultCard: async (l,...args) => scoped(l, await resultCard(l,...args)),
    dropCard, summarise, scorecard, captainPanel: (l,u,out) => scoped(l,captainPanel(l,u,out)), statsCard, leaderboardCard, historyCard
};
