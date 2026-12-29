// Draws the scoreboards. Every function returns a PNG buffer, or null if the image
// library isn't installed, and the same information is then shown as text.
const path = require("node:path");
const f = require("./format");
const { totalsFor } = require("../systems/engine");

let canvas = null;
try {
    if (process.env.CRICKET_TEXT_ONLY === "1") throw new Error("Text mode");
    canvas = require("@napi-rs/canvas");
    const font = (file, family) => canvas.GlobalFonts.registerFromPath(path.join(__dirname, "..", "assets", "fonts", file), family);
    font("barlow-latin-500-normal.woff2", "MW Body");
    font("barlow-latin-600-normal.woff2", "MW Strong");
    font("barlow-condensed-latin-600-normal.woff2", "MW Label");
    font("barlow-condensed-latin-700-normal.woff2", "MW Score");
} catch {
    canvas = null;
    console.warn("Scoreboard images disabled. Using text scorecards.");
}

// Sized so the text stays readable when a phone shrinks it to fit the chat.
const W = 880, PAD = 20, IN = 22, INNER = W - PAD * 2;
const arena = require("./arena");
const brand = require("./brand");
const INK = { bg: "#080E2A", panel: "#111E46", raised: "#21366C", line: "#405383", text: "#FFFFFF", soft: "#C2D1F5", A: "#ff7d9c", B: "#65c6ff", bot: "#d5e2ff", gold: "#ffda55" };
const FALLBACK = '"Segoe UI", "Noto Sans", "Noto Sans CJK SC", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// Keep the stored name intact. Only abbreviate when the full name would be clipped.
function fitName(name, fits) {
    if (fits(name)) return name;
    const parts = name.trim().split(/[\s_.]+/u).filter(Boolean);
    if (parts.length > 1 && /[_.]official$/i.test(name)) parts.pop();
    if (parts.length < 2) return name;
    const surname = parts.pop();
    const initials = parts.map(part => graphemes.segment(part).containing(0).segment.toUpperCase());
    const abbreviated = [...initials, surname].join(" ");
    if (fits(abbreviated)) return abbreviated;
    const short = initials[0] + " " + surname;
    if (fits(short)) return short;
    return fits(surname) ? surname : short;
}

function page(height, width = W, plain = false) {
    const cv = canvas.createCanvas(width, Math.ceil(height)), g = cv.getContext("2d");
    g.fillStyle = INK.bg;
    g.fillRect(0,0,width,height);
    if (!plain) {
        arena.header(g,width,146);
        g.fillStyle = arena.gradient(g,0,0,0,146,"#090e3540","#080e2ac9");
        g.fillRect(0,0,width,146);
        arena.shape(g,INK.gold,0,0,190,0,180,8,0,8);
    }
    const p = {
        g,
        done: () => cv.toBuffer("image/png"),
        font: (font, size) => { g.font = `${size}px "${font}", ${FALLBACK}`; },
        /** Draws text, shortened to fit `max`, and returns its width. */
        text(value, x, y, { font = "MW Body", size = 24, color = INK.text, align = "left", max = Infinity, min = size } = {}) {
            // Shrink down to `min` first, and only then shorten.
            while (size > min && p.width(String(value), font, size) > max) size -= 1;
            p.font(font, size);
            g.fillStyle = color;
            g.textAlign = align;
            let shown = String(value).replace(/[\r\n\t]+/g," ");
            if (g.measureText(shown).width > max) {
                const chars = Array.from(graphemes.segment(shown), part => part.segment);
                while (g.measureText(shown).width > max && chars.length > 1) {
                    chars.pop();
                    shown = chars.join("").trimEnd() + "…";
                }
            }
            g.fillText(shown, x, y);
            return g.measureText(shown).width;
        },
        player(name, x, y, options, prefix = "") {
            const {font, min, size, isBot} = options;
            const radius = isBot ? Math.round(size * .15) : 0;
            const space = radius * 3, max = options.max - space;
            const display = fitName(name, candidate => p.width(prefix + candidate, font, min) <= max);
            const centered = options.align === "center";
            const width = p.text(prefix + display, x + (centered ? space/2 : space), y, {...options,max});
            if (isBot) {
                const cx = x + radius - (centered ? (width+space)/2 : 0), cy = y - min*.36;
                arena.shape(g,INK.bot,cx-radius,cy,cx,cy-radius,cx+radius,cy,cx,cy+radius);
            }
            return width + space;
        },
        width(value, font, size) { p.font(font, size); return g.measureText(value).width; },
        label: (value, x, y, extra = {}) => p.text(value, x, y, { font: "MW Label", size: 21, color: INK.soft, ...extra }),
        box(x, y, w, h, color, r = 14) { g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); },
        rule(x, y, w) { g.fillStyle = INK.line; g.fillRect(x, Math.round(y), w, 1); },
        dot(x, y, r, color, ring = INK.panel) {
            g.fillStyle = ring; g.beginPath(); g.arc(x, y, r + 2, 0, Math.PI * 2); g.fill();
            g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
        }
    };
    return p;
}

const whoIn = summary => id => summary.players[id]?.name || "Unknown";
const niceStep = (max, ticks = 4) => [1, 2, 5, 10, 20, 25, 50, 100, 200].find(s => max / s <= ticks) || 500;

// ------------------------------------
// OVER BALLS
// ------------------------------------

const timeline = require("./over");
const ballCache = new Map();
function badge(mark, size = 128) {
    const key = mark + "/" + size;
    if (ballCache.has(key)) return ballCache.get(key);
    const cv = canvas.createCanvas(size, size), g = cv.getContext("2d");
    // Two short arcs of seam stitching leave a wide centre for the score.
    const lightInk = mark === "0" || mark === "W";
    const ink = lightInk ? "#FFFFFF" : "#071C2B";
    g.beginPath();
    g.arc(size/2, size/2, size/2, 0, 2*Math.PI);
    g.fillStyle = timeline.colours[mark];
    g.fill();
    const shade = g.createLinearGradient(0,0,0,size);
    shade.addColorStop(0,"rgba(255,255,255,0.22)");
    shade.addColorStop(0.50,"rgba(255,255,255,0)");
    shade.addColorStop(1,"rgba(0,15,34,0.13)");
    g.fillStyle = shade;
    g.fill();
    g.save();
    g.strokeStyle = ink;
    g.globalAlpha = 0.42;
    g.lineCap = "round";
    g.lineWidth = size * 0.025;
    g.setLineDash([size*0.042, size*0.066]);
    for (const angle of [-0.14, Math.PI-0.14]) {
        g.beginPath();
        g.arc(size/2, size/2, size*0.427, angle-0.55, angle+0.55);
        g.stroke();
    }
    g.restore();
    g.fillStyle = ink;
    if (mark === "0") {
        g.beginPath();
        g.arc(size / 2, size / 2, size * 0.135, 0, 2 * Math.PI);
        g.fill();
    } else {
        // Measure visible ink rather than the line box so W and all digits
        // centre on the same baseline, even in a small inline emoji.
        g.font = Math.round(size * (mark === "W" ? 0.75 : 0.94)) + 'px "MW Score", sans-serif';
        const m = g.measureText(mark);
        const width = m.actualBoundingBoxRight + m.actualBoundingBoxLeft;
        g.translate(size/2, size/2);
        g.scale(Math.min(mark === "W" ? 0.97 : 1.28, size * 0.69 / width), 1);
        g.fillText(mark, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight)/2,
            (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent)/2);
    }
    ballCache.set(key,cv);
    return cv;
}
function emojiImage(mark) {
    return canvas && badge(mark).toBuffer("image/png");
}

// ------------------------------------
// LIVE SCOREBOARD
// The same two sections sit side by side on wide screens and stack in chat.
const boards = new WeakMap();

const { teamCode } = require("../systems/players");

function crest(p, x, code, color) {
    const {g} = p;
    g.save();
    g.translate(x, 70);
    for (let i = 0; i < 48; i++) {
        g.rotate(Math.PI / 24);
        p.box(0, 53, 2, i % 2 ? 9 : 16, "#ffffff40", 0);
    }
    p.dot(0, 0, 51, color, "#ffffff85");
    for (const [scale, ink] of [[1, "#ffda72"], [.91, "#071f49"]]) {
        g.save(); g.scale(scale,scale);
        arena.shape(g,ink,-41,-28,0,-34,41,-28,36,15,0,45,-36,15);
        g.restore();
    }
    p.text(code,0,11,{font:"MW Score",align:"center",size:35,min:22,max:65});
    arena.shape(g,"#ffda72",-9,20,9,20,0,29);
    g.restore();
}

const blue = { gradient: ["#002b76","#0066bd","#003d91"], ink: "#ffffff", score: "#a8e4ff" };
const crimson = { gradient: ["#7a0c2e","#d81e4f","#a01240"], ink: "#ffffff", score: "#ffd3de" };

function lobbyImage({mode, teams, overs, toss, status}) {
    if (!canvas) return null;
    const count=Math.max(1,...teams.map(t=>t.players.length));
    const rowH=count>7?55:65, top=218, bottom=top+count*rowH;
    const p=page(bottom+77,W,true), {g}=p;
    p.box(0,0,W,60,arena.gradient(g,0,0,W,0,"#142956","#080f25","#152854"),0);
    brand(g,0,0,60);
    p.label(mode.toUpperCase()+"   /   LOBBY",W/2,41,{...middle,size:31,max:366,min:25});
    const stateColor=status==="IN PLAY"?"#74caff":"#63efbf";
    const sw=p.width(status,"MW Label",29);
    p.dot(W-37-sw,30,7,stateColor,INK.bg);
    p.label(status,W-18,40,{...right,size:29,color:stateColor});
    for(const [i,team] of teams.entries()) {
        const x=i*440, t=theme(team.side), accent=highlight(team.side);
        const align=i?"right":"left", anchor=i?750:130;
        g.save(); g.beginPath(); g.rect(x,60,440,158); g.clip();
        p.box(x,60,440,158,arena.gradient(g,0,60,0,218,...t.gradient),0);
        for(let j=0;j<6;j++) {
            const dx=x+(i?50:390)+(i?1:-1)*j*12;
            arena.shape(g,"#ffffff30",dx,60,dx+4,60,dx+(i?86:-86),218,dx+(i?82:-90),218);
        }
        g.save(); g.translate(i?755:5,76); g.scale(.9,.9);
        crest(p,67,team.code,t.gradient[0]); g.restore();
        headline(p,team.name.toUpperCase(),anchor,141,54,245,{align,color:t.ink,min:32});
        p.label(f.plural(team.players.length,"player").toUpperCase(),anchor,183,{align,size:32,color:t.ink});
        g.restore();
        for(let j=0;j<count;j++) {
            const y=top+j*rowH, player=team.players[j], cy=y+rowH/2;
            p.box(x,y,440,rowH,j%2?"#101e3c":"#0a152f",0);
            p.box(x,y,5,rowH,accent,0);
            if (!player) {
                if(j===team.players.length) p.label("Open spot",x+220,cy+11,{...middle,size:32,color:"#9eafd0"});
                continue;
            }
            const {n,name,role,captain,isBot}=player;
            p.label(String(n).padStart(2,"0"),x+18,cy+10,{size:29,color:"#9eafd0"});
            const width=p.player(name,x+62,cy+13,{font:"MW Label",size:38,min:28,max:captain?234:278,isBot});
            if(captain) {
                const cx=x+62+width+24;
                p.dot(cx,cy,15,accent,INK.bg);
                headline(p,"C",cx,cy+9,25,22,{...middle,color:INK.bg});
            }
            p.label(role,x+421,cy+11,{...right,size:30,color:accent});
        }
    }
    arena.shape(g,"#08132e",389,139,414,95,466,95,491,139,466,183,414,183);
    arena.slant(p,"VS",437,155,{...middle,size:47});
    p.box(0,bottom,W,77,"#142650",0);
    p.box(0,bottom,W,2,INK.line,0);
    p.label("OVERS",20,bottom+48,{size:30});
    headline(p,overs || "–",114,bottom+52,41,66);
    p.box(197,bottom+16,2,44,INK.line,0);
    p.label("TOSS",219,bottom+48,{size:30});
    headline(p,toss,294,bottom+50,35,277);
    p.box(586,bottom+16,2,44,INK.line,0);
    p.label("C  Captain",610,bottom+48,{size:29});
    arena.shape(g,INK.bot,762,bottom+38,769,bottom+31,776,bottom+38,769,bottom+45);
    p.label("Bot",788,bottom+48,{size:29});
    return p.done();
}

// Only the two team-colour backgrounds are retained per renderer.
const ribbons = new Map();
function ribbon(team) {
    if (!ribbons.has(team)) {
        const {gradient}=team;
        const cv=canvas.createCanvas(800,140), g=cv.getContext("2d");
        g.fillStyle=arena.gradient(g,0,0,0,140,...gradient); g.fillRect(0,0,800,140);
        g.beginPath(); g.moveTo(0,45); g.quadraticCurveTo(210,114,800,98);
        g.lineTo(800,112); g.quadraticCurveTo(360,130,0,76);
        g.fillStyle=arena.gradient(g,0,0,800,0,"#ffffff35","#ffffff03","#ffffff17");
        g.fill();
        g.fillStyle="#061b4699";
        for (const y of [0,136]) g.fillRect(0,y,800,4);
        ribbons.set(team,cv);
    }
    return ribbons.get(team);
}

function liveImage(b, inn) {
    if (!canvas) return null;
    const key = JSON.stringify(b), hit = boards.get(inn);
    if (hit?.key === key) return hit.png;

    const w = b.wide ? 1600 : 800, h = b.wide ? 140 : 280;
    const p = page(h + (b.need ? 60 : 0), w, true), {g} = p;
    const batting = teamCode(b.code || b.team), bowling = teamCode(b.opponentCode || b.opponent || (b.side === "A" ? "Team B" : "Team A"));
    const [bat, bowl] = b.side === "B" ? [blue,crimson] : [crimson,blue];
    const right = {align:"right"}, center = {align:"center"};
    let ink = bat.ink;
    const type = (value,x,y,size,max,extra={}) => p.text(value,x,y,{
        font:"MW Score",size,min:Math.round(size*.7),max,color:ink,...extra
    });
    g.drawImage(ribbon(bat),0,0);
    crest(p,67,batting,bat.gradient[0]);
    type(batting,132,69,53,89);
    type(b.score.replace("/", "-"),230,70,69,126,{color:bat.score});
    type("vs "+bowling,132,121,40,105);
    type(b.overs+" / "+b.of,354,121,40,116,right);
    p.box(367,19,3,102,ink+"70",0);
    const batters = b.rows.slice(0,-1);
    batters.forEach((row,i)=>{
        const y = batters.length === 1 ? 87 : 57+i*62;
        if (row.on) arena.shape(g,ink,382,y-29,405,y-15,382,y,389,y-15);
        p.player(row.name.toUpperCase(),414,y,{font:"MW Label",size:46,min:32,max:225,color:ink,isBot:row.isBot});
        type(row.big,719,y,51,73,right);
        type(row.small.replace(/^off /,""),782,y,38,54,{...right,color:ink+"e0"});
    });

    g.save();
    g.translate(b.wide ? 800 : 0,b.wide ? 0 : 140);
    g.drawImage(ribbon(bowl),0,0);
    ink = "#ffffff";
    const shade = g.createLinearGradient(0,0,265,0);
    shade.addColorStop(0,"#092455"); shade.addColorStop(.19,"#06132c");
    shade.addColorStop(.87,"#06132c"); shade.addColorStop(1,"#06132c00");
    p.box(0,0,265,140,shade,0);
    type(b.catching ? "CATCH" : "RUN-RATE",122,54,42,212,center);
    if (b.catching) p.player(b.catching,122,119,{...center,isBot:b.catchingBot,font:"MW Score",size:45,min:32,max:214});
    else type(b.rate || "–",122,119,70,214,center);
    p.box(244,19,3,102,"#ffffff70",0);
    ink = bowl.ink;
    const bowler = b.rows.at(-1);
    p.player(bowler.name.toUpperCase(),266,57,{font:"MW Label",size:46,min:32,max:229,color:ink,isBot:bowler.isBot});
    type(bowler.big,600,57,51,99,right);
    type(bowler.small.replace(/ ov$/,""),674,57,37,58,right);
    for (let i=0; i<6; i++) {
        const mark=b.over.marks[i], x=267+i*54;
        g.strokeStyle=ink+"bb"; g.lineWidth=3;
        g.strokeRect(x,73,47,49);
        if (mark === undefined) continue;
        const boundary = mark === "4" || mark === "6";
        const fill = boundary ? timeline.colours[mark] : mark === "W" ? "#39001e" : "#fff";
        p.box(x,73,47,49,fill,0);
        type(mark,x+23.5,113,43,44,{...center,color:mark==="W" ? "#fff" : "#230e23"});
    }
    type(b.over.total || "0 runs",633,108,32,80,center);
    crest(p,735,bowling,bowl.gradient[0]);
    g.restore();
    if (b.need) {
        p.box(0,h,w,60,"#06132c",0);
        brand(g,0,h,60);
        type(b.need,(w+118)/2,h+45,46,w-146,{...center,color:"#ffda55"});
    }

    const png = p.done();
    boards.set(inn, { key, png });
    return png;
}

// ------------------------------------
// WICKET
// ------------------------------------

function drawCatch(p, {fielder, bowler, keeper, fielderBot, bowlerBot}, x, y, detail) {
    const marker = keeper ? " (wk)" : "";
    const markerSize = Math.min(32,detail.size);
    const markerWidth = p.width(marker,detail.font,markerSize);
    const gap = 18, available = detail.max-gap;
    const max = available/2 - markerWidth/2;
    const caught = p.player(fielder,x,y,{...detail,max,isBot:fielderBot},"c ");
    if (keeper) p.text(marker,x+caught,y,{...detail,size:markerSize});
    const offset = caught+markerWidth+gap;
    p.player(bowler,x+offset,y,{...detail,max:detail.max-offset,isBot:bowlerBot},"b ");
}

function wicketImage(w) {
    if (!canvas) return null;
    const p = page(140,800,true), {g} = p;
    const team = w.side === "B" ? blue : crimson;
    const accent = team === blue ? crimson : blue;
    p.box(0,0,800,140,arena.gradient(g,0,0,0,140,...team.gradient),0);
    for (const x of [0,792]) p.box(x,0,8,140,accent.score,0);
    crest(p,75,teamCode(w.code || w.team),team.gradient[0]);

    // Weight the last name more heavily when the whole name fits.
    const name = w.name.trim().toUpperCase();
    const split = name.lastIndexOf(" ") + 1;
    const first = name.slice(0,split), last = name.slice(split);
    const width = p.width(first,"MW Label",58);
    if (!w.isBot && width + p.width(last,"MW Score",58) <= 460) {
        p.label(first,150,65,{size:58,color:team.ink});
        p.text(last,150+width,65,{font:"MW Score",size:58,color:team.ink});
    } else {
        p.player(name,150,65,{font:"MW Score",size:58,min:38,max:460,color:team.ink,isBot:w.isBot});
    }
    p.box(144,79,475,51,arena.gradient(g,0,79,0,130,...accent.gradient),0);
    const detail = {font:"MW Label",size:42,min:31,color:accent.ink};
    if (w.catchCredit) {
        drawCatch(p,w.catchCredit,157,118,{...detail,min:28,max:450});
    } else {
        const prefix = w.how.match(/^(?:Bowled|Caught) by /)?.[0] || "";
        p.player(w.how.slice(prefix.length),157,118,{...detail,max:450,isBot:w.creditBot},prefix);
    }
    p.box(626,18,2,104,team.ink+"55",0);
    const runs = String(w.runs), balls = String(w.balls);
    const runSize = runs.length > 2 ? 62 : 76;
    const ballSize = balls.length > 2 ? 33 : 40;
    const runWidth = p.width(runs,"MW Score",runSize);
    const start = 710 - (runWidth + 8 + p.width(balls,"MW Label",ballSize))/2;
    p.text(runs,start,75,{font:"MW Score",size:runSize,color:team.score});
    p.label(balls,start+runWidth+8,75,{size:ballSize,color:team.ink});
    p.label("SR "+(w.balls ? f.strikeRate(w.runs,w.balls) : "–"),710,119,
        {size:36,align:"center",color:team.ink});
    return p.done();
}

// Broadcast scorecards share the live strip's colours and team codes.
const theme = side => side === "A" ? crimson : blue;
const highlight = side => INK[side];
const codeFor = (s, side) => s.codes?.[side] || teamCode(s.teams[side]);
const right = {align:"right"}, middle = {align:"center"};
function headline(p, value, x, y, size, max, extra = {}) {
    p.text(value,x,y,{font:"MW Score",size,min:Math.round(size*.68),max,...extra});
}
function masthead(p,s,title) {
    const {g}=p;
    p.box(0,0,W,64,arena.gradient(g,0,0,W,0,"#132f77","#080d26","#133465"),0);
    p.box(0,62,W,2,arena.gradient(g,0,0,W,0,"#2362d7","#ffdf8a","#2362d7"),0);
    brand(g,0,0,62);
    headline(p,title,140,46,41,530);
    const mode = s.superOver ? "SUPER OVER" : f.plural(s.overs,"over").toUpperCase();
    p.label(mode,W-20,44,{...right,size:30,max:176,min:23});
}
function teamBar(p,s,side,y,score,overs) {
    const {g}=p, t=theme(side);
    p.box(0,y,W,98,arena.gradient(g,0,0,W,0,t.gradient[1],t.gradient[0],"#0a1028","#05091a"),0);
    g.save(); g.translate(7,y); g.scale(.7,.7);
    crest(p,68,codeFor(s,side),t.gradient[0]);
    g.restore();
    headline(p,s.teams[side].toUpperCase(),111,y+64,51,420,{color:t.ink});
    p.label(overs,551,y+60,{size:31,color:INK.text,max:120,min:24});
    headline(p,score,W-17,y+71,70,172,{...right,color:highlight(side)});
    p.box(0,y+96,W,2,highlight(side),0);
}
function tableLine(p,side,y,h,active=false) {
    const t=theme(side);
    const colors = active ? t.gradient : [t.gradient[0]+"55","#0b112b","#090f27",t.gradient[0]+"38"];
    p.box(0,y,W,h,arena.gradient(p.g,0,0,W,0,...colors),0);
    p.rule(0,y+h-1,W);
}
function leaders(inn) {
    const st=inn.stats;
    const bats=[...inn.batted].sort((a,b)=>st[b].runs-st[a].runs || st[a].balls-st[b].balls);
    const bowls=inn.bowlers.filter(id=>st[id].ballsBowled)
        .sort((a,b)=>st[b].wickets-st[a].wickets || st[a].runsConceded/st[a].ballsBowled-st[b].runsConceded/st[b].ballsBowled);
    return {bats, bowls};
}

function resultImage(summary, { chart = false } = {}) {
    if (!canvas) return null;
    const sections=summary.innings.slice(0,2).map(inn=>{
        const {bats,bowls}=leaders(inn);
        return {inn,bats,bowls,count:Math.min(4,Math.max(1,bats.length,bowls.length))};
    });
    const single=sections.length===1;
    const cy=64+sections.reduce((h,s)=>h+143+s.count*53,0)+(single?78:0)+80, ch=286;
    const p=page(chart?cy+ch+PAD:cy,W,true), {g}=p, who=whoIn(summary);
    masthead(p,summary,"MATCH SUMMARY");
    let y=64;
    for (const {inn,bats,bowls,count} of sections) {
        teamBar(p,summary,inn.batting,y,inn.score+"-"+inn.wickets,f.overs(inn.balls)+" OV");
        y+=98;
        for (const [x,side,labels] of [[0,inn.batting,["BATTING","R","B"]],[440,inn.bowling,["BOWLING","W–R","OV"]]]) {
            [16,358,423].forEach((dx,i)=>p.label(labels[i],x+dx,y+31,{size:26,color:highlight(side),align:i?"right":"left"}));
        }
        y+=45;
        for(let i=0;i<count;i++,y+=53) {
            tableLine(p,inn.batting,y,53);
            p.box(440,y,440,52,arena.gradient(g,440,0,880,0,"#0b112b","#0b112b",theme(inn.bowling).gradient[0]+"55"),0);
            p.box(439,y,2,53,INK.line,0);
            for(const [x,id] of [[0,bats[i]],[440,bowls[i]]]) {
                if(!id) continue;
                const st=inn.stats[id];
                p.player(who(id).toUpperCase(),x+16,y+39,{font:"MW Label",size:38,min:28,max:230,isBot:summary.players[id]?.isBot});
                headline(p,x?st.wickets+"-"+st.runsConceded:st.runs+(st.out?"":"*"),x+358,y+40,42,104,right);
                p.label(x?f.overs(st.ballsBowled):st.balls,x+423,y+38,{...right,size:33,max:56,min:25});
            }
        }
    }
    if (single) {
        const inn=summary.innings[0], recent=inn.worm.slice(-6);
        const info=[summary.target ? "TARGET  "+summary.target : "BALLS LEFT  "+(6*summary.overs-inn.balls),
            "RUN RATE  "+f.economy(inn.score,inn.balls),
            "LAST "+recent.length+" BALLS  "+(inn.score-(inn.worm.at(-7)?.s || 0)),
            inn.solo ? "WKTS  "+inn.wickets : "STAND  "+inn.partnership.runs+" ("+inn.partnership.balls+")"];
        info.forEach((v,i)=>headline(p,v,110+i*220,y+50,31,210,{...middle,color:INK.soft}));
        y+=78;
    }
    p.box(0,y,W,80,arena.gradient(g,0,0,W,0,"#0c1c41","#1547a8","#0c1c41"),0);
    headline(p,(summary.result || "Match in progress").toUpperCase(),W/2,y+54,45,W-32,middle);
    if (!chart) return p.done();
    // Runs over time, one line per team
    p.box(PAD, cy, INNER, ch, INK.panel);
    p.label("TOTAL RUNS BY OVER", PAD + IN, cy + 38,{size:28});
    p.text("Dots are wickets", PAD + INNER - IN, cy + 38, { size: 25, color: INK.soft, align: "right" });
    const px = PAD + 72, py = cy + 66, plotW = INNER - 288, plotH = ch - 116;
    const maxRuns = Math.max(4, ...summary.innings.map(i => i.score)), step = niceStep(maxRuns), topRun = Math.ceil(maxRuns / step) * step;
    const X = b => px + b / (summary.overs * 6) * plotW, Y = r => py + plotH - r / topRun * plotH;
    for (let r = 0; r <= topRun; r += step) {
        p.rule(px, Y(r), plotW);
        p.text(r, px - 14, Y(r) + 7, { size: 20, color: INK.soft, align: "right" });
    }
    const overStep = Math.max(1, Math.ceil(summary.overs / 5));
    for (let o = overStep; o <= summary.overs; o += overStep) p.text(o, X(o * 6), py + plotH + 30, { size: 20, color: INK.soft, align: "center" });
    const ends = [];
    for (const inn of summary.innings.slice(0, 2)) {
        g.strokeStyle = highlight(inn.batting);
        g.lineWidth = 3;
        g.lineJoin = g.lineCap = "round";
        g.beginPath();
        g.moveTo(X(0), Y(0));
        inn.worm.forEach((q, i) => g.lineTo(X(i + 1), Y(q.s)));
        g.stroke();
        inn.worm.forEach((q, i) => { if (q.w) p.dot(X(i + 1), Y(q.s), 5, highlight(inn.batting)); });
        ends.push({ y: Y(inn.score), inn });
    }
    // Names in a column on the right, nudged apart if the scores are close.
    const low = py + 8, high = py + plotH - 6, gap = 32;
    ends.sort((a, b) => a.y - b.y);
    for (const e of ends) e.y = Math.min(Math.max(e.y, low), high);
    if (ends.length === 2 && ends[1].y - ends[0].y < gap) {
        ends[0].y = Math.min(Math.max((ends[0].y + ends[1].y - gap) / 2, low), high - gap);
        ends[1].y = ends[0].y + gap;
    }
    for (const e of ends) {
        const lx = px + plotW + 20;
        p.box(lx, e.y - 7, 14, 14, highlight(e.inn.batting), 3);
        p.text(codeFor(summary,e.inn.batting), lx + 22, e.y + 7, { font: "MW Strong", size: 26, max: PAD + INNER - 20 - lx - 22 });
    }
    return p.done();
}

// ------------------------------------
// ONE INNINGS
// ------------------------------------

// Group the cumulative run history into overs, including the current partial over.
function overBars(inn, bowlerId) {
    const bars=[];
    inn.worm.forEach((ball,i)=>{
        if (bowlerId && ball.bowlerId!==bowlerId) return;
        const number=Math.floor(i/6)+1;
        if (bars.at(-1)?.number!==number) bars.push({number,runs:0,wickets:0});
        const bar=bars.at(-1);
        bar.runs+=ball.s-(inn.worm[i-1]?.s || 0);
        bar.wickets+=ball.w;
    });
    return bars;
}
function chartBars(p,bars,side,x,y,w,h) {
    const accent=highlight(side);
    const max=Math.max(6,...bars.map(bar=>bar.runs));
    const step=Math.min(49,(h-10)/Math.max(1,bars.length));
    p.box(x,y,w,h,"#0b1431",0);
    if (!bars.length) return;
    for (let i=0;i<=3;i++) p.box(x+38+(w-93)*i/3,y,1,h,INK.line,0);
    bars.forEach(({number,runs,wickets},i)=>{
        const cy=y+6+step*(i+.5), size=Math.min(28,step*.94);
        p.label(number,x+29,cy+size*.33,{...right,size});
        const length=(w-93)*runs/max;
        p.box(x+38,cy-step*.24,Math.max(2,length),step*.48,accent,0);
        p.label(runs,x+w-8,cy+size*.33,{...right,size,color:INK.text});
        if(wickets) {
            const cx=x+48+length;
            p.dot(cx,cy,Math.min(step*.35,10),"#fff","#0b1431");
            if(wickets>1) headline(p,wickets,cx,cy+6,18,14,{...middle,color:INK.bg});
        }
    });
}
function inningsFooter(p,inn,y,code) {
    p.box(0,y,W,83,"#050a1d",0);
    p.box(0,y,W,3,highlight(inn.batting),0);
    p.label("OVERS  "+f.overs(inn.balls),20,y+54,{size:37,color:INK.text});
    p.label("RUN RATE  "+f.economy(inn.score,inn.balls),234,y+54,{size:36,color:INK.text});
    p.label(code || "TOTAL",554,y+53,{size:33,max:105});
    headline(p,inn.score+"-"+inn.wickets,W-19,y+63,66,192,{...right,color:highlight(inn.batting)});
}
function inningsImage(summary,index) {
    if (!canvas) return null;
    const inn=summary.innings[index], side=inn.batting, who=whoIn(summary);
    const current=summary.live && index===summary.innings.length-1;
    const ids=[...inn.batted,...inn.order.filter(id=>!inn.batted.includes(id))];
    const bars=overBars(inn), rowH=Math.max(74,Math.ceil(26*bars.length/ids.length));
    const end=207+ids.length*rowH, p=page(end+83,W,true);
    masthead(p,summary,(current?"LIVE  /  ":"")+(index?"2ND":"1ST")+" INNINGS");
    teamBar(p,summary,side,64,inn.score+"-"+inn.wickets,f.overs(inn.balls)+" OV");
    for(const [txt,x] of [["BATTING",18],["RUNS",466],["BALLS",554],["RUNS BY OVER",674]])
        p.label(txt,x,194,{size:28,color:highlight(side)});
    ids.forEach((id,i)=>{
        const y=207+i*rowH, st=inn.stats[id], played=inn.batted.includes(id);
        const here=current && (id===inn.striker || id===inn.nonStriker);
        const active=played && !st.out && (here || !current);
        const ink=active?theme(side).ink:INK.text;
        tableLine(p,side,y,rowH,active);
        p.player(who(id).toUpperCase(),18,y+rowH/2-1,{font:"MW Score",size:39,min:29,max:416,color:ink,isBot:summary.players[id]?.isBot});
        const detail={font:"MW Label",size:30,min:24,max:425,color:active?ink:INK.soft};
        const wicket=inn.fow?.find(item=>item.batterId===id);
        const line=y+rowH/2+29;
        if (wicket?.bowlerId && wicket.fielderId) {
            drawCatch(p,{fielder:who(wicket.fielderId),bowler:who(wicket.bowlerId),
                fielderBot:summary.players[wicket.fielderId]?.isBot, bowlerBot:summary.players[wicket.bowlerId]?.isBot,
                keeper:summary.players[wicket.fielderId]?.role==="wk"},18,line,detail);
        } else if(wicket?.bowlerId) p.player(who(wicket.bowlerId),18,line,{...detail,isBot:summary.players[wicket.bowlerId]?.isBot},"b ");
        else p.text(st.dismissal || (!played ? current?"YET TO BAT":"DID NOT BAT" : here?"BATTING":current?"RETIRED":"NOT OUT"),18,line,detail);
        if (!played) return;
        headline(p,st.runs,526,y+rowH/2+16,48,78,{...right,color:ink});
        p.label(st.balls,611,y+rowH/2+13,{...right,size:37,color:ink});
    });
    chartBars(p,bars,side,633,207,247,end-207);
    inningsFooter(p,inn,end,codeFor(summary,inn.batting));
    return p.done();
}

function bowlingImage(summary,index) {
    if (!canvas) return null;
    const inn=summary.innings[index], side=inn.bowling, who=whoIn(summary);
    const bowlers=inn.bowlers.filter(id=>inn.stats[id].ballsBowled);
    const lead=leaders(inn).bowls[0];
    const bars=lead && inn.worm.every(ball=>ball.bowlerId) ? overBars(inn,lead) : [];
    const y0=211+Math.max(1,bowlers.length)*60;
    const panelH=lead ? Math.max(135,48+bars.length*30) : 0;
    const end=y0+panelH+124, p=page(end+83,W,true);
    masthead(p,summary,(index?"2ND":"1ST")+" INNINGS  /  BOWLING");
    teamBar(p,summary,side,64,inn.wickets+" W",f.overs(inn.balls)+" OV");
    const cols=[380,516,652,800];
    p.box(0,162,W,49,theme(side).gradient[1],0);
    p.label("BOWLER",18,197,{size:29,color:theme(side).ink});
    ["OVERS","RUNS","WKTS","ECON"].forEach((t,i)=>p.label(t,cols[i],197,{...middle,size:29,color:theme(side).ink}));
    if(!lead) p.label("No balls bowled yet",18,254,{size:32});
    bowlers.forEach((id,i)=>{
        const y=211+i*60,st=inn.stats[id];
        tableLine(p,side,y,60);
        p.player(who(id).toUpperCase(),18,y+43,{font:"MW Label",size:39,min:28,max:290,isBot:summary.players[id]?.isBot});
        const values=[f.overs(st.ballsBowled),st.runsConceded,st.wickets,(6*st.runsConceded/st.ballsBowled).toFixed(2)];
        values.forEach((v,j)=>headline(p,v,cols[j],y+44,41,j===3?132:110,{...middle,color:j===2?highlight(side):INK.text}));
    });
    if (lead) {
        const st=inn.stats[lead];
        p.box(0,y0,W,panelH,"#0b1530",0);
        p.box(0,y0,360,panelH,arena.gradient(p.g,0,y0,0,y0+panelH,...theme(side).gradient),0);
        const mid=y0+panelH/2;
        p.label("LEADING BOWLER",19,mid-21,{size:29,color:theme(side).ink});
        p.player(who(lead).toUpperCase(),18,mid+30,{font:"MW Score",size:46,min:32,max:326,color:theme(side).ink,isBot:summary.players[lead]?.isBot});
        headline(p,st.wickets+"-"+st.runsConceded,502,mid+24,66,147,right);
        if (bars.length) {
            p.label("RUNS BY OVER",710,y0+32,{...middle,size:27});
            chartBars(p,bars,side,548,y0+38,322,panelH-38);
        } else p.label(f.overs(st.ballsBowled)+" OVERS",710,mid+14,{...middle,size:39});
    }
    const fy=y0+panelH;
    p.label("FALL OF WICKETS",18,fy+34,{size:29,color:highlight(side)});
    if(!inn.fow.length) p.label("No wickets",18,fy+91,{size:36});
    const slot=Math.min(124,W/Math.max(1,inn.fow.length));
    inn.fow.forEach((w,i)=>{
        const cx=(i+.5)*slot;
        p.box(i*slot,fy+44,slot-2,76,INK.panel,0);
        headline(p,w.score,cx,fy+84,39,slot-6,middle);
        p.label(w.over,cx,fy+111,{...middle,size:25});
    });
    inningsFooter(p,inn,end,codeFor(summary,inn.batting));
    return p.done();
}

// EVERY PLAYER'S FIGURES
// ------------------------------------

function statsImage(summary) {
    if (!canvas) return null;
    const teams = ["A", "B"].map(side => ({
        side,
        rows: Object.keys(summary.players).filter(id => summary.players[id].side === side)
            .map(id => ({ id, st: totalsFor(summary.innings, id) }))
            .sort((a, b) => b.st.runs - a.st.runs || b.st.wickets - a.st.wickets || b.st.catches - a.st.catches)
    }));
    const rowH = 60, height = t => 78 + t.rows.length * rowH + 10;
    const p = page(112 + teams.reduce((s, t) => s + height(t) + 18, 0) + PAD - 18);
    const x = PAD + IN, right = PAD + INNER - IN, wide = INNER - IN * 2, cols = [["RUNS", right - 300], ["BOWLING", right - 128], ["CATCHES", right]];
    brand(p.g,0,12,80);
    p.text("PLAYER STATS", 177, 80, { font: "MW Score", size: 54 });
    if (summary.live) p.label("LIVE", PAD + INNER, 76, { size: 32, color: INK.gold, align: "right" });

    let y = 112;
    for (const team of teams) {
        p.box(PAD, y, INNER, height(team), INK.panel, 0);
        p.box(PAD, y, INNER, 78, "#143486", 0);
        p.box(x, y + 28, 22, 22, INK[team.side], 5);
        p.text(summary.teams[team.side], x + 36, y + 53, { font: "MW Score", size: 38, min: 24, max: 300 });
        for (const [label, cx] of cols) p.label(label, cx, y + 52, { size: 28, align: "right" });
        let row = y + 78;
        for (const { id, st } of team.rows) {
            const star = summary.potm?.id === id;
            p.rule(x, row, wide);
            p.player(whoIn(summary)(id), x, row + 43, { font: "MW Label", size: 39, min: 29, max: 330, isBot:summary.players[id]?.isBot, color: star ? INK.gold : INK.text }, star ? "★ " : "");
            const values = [
                summary.innings.some(i => i.batted.includes(id)) ? `${st.runs}${st.out ? "" : "*"} (${st.balls})` : "–",
                st.ballsBowled ? `${st.wickets}-${st.runsConceded}` : "–", st.catches || "–"
            ];
            values.forEach((v, i) => p.text(v, cols[i][1], row + 41, { font: "MW Score", size: 39, min: 28, max: 135, align: "right", color: v === "–" ? INK.soft : INK.text }));
            row += rowH;
        }
        y += height(team) + 18;
    }
    return p.done();
}

// ------------------------------------
// PLAYER OF THE MATCH
// ------------------------------------

function trophy(p,x,y) {
    const {g}=p;
    g.save();
    g.translate(x,y);
    const metal=arena.gradient(g,-64,0,64,0,"#ad5d0e","#ffda66","#fff6c0","#ffc538","#ac580e","#ffe694");
    const edge=arena.gradient(g,-78,0,78,0,"#ffd255","#fff9ce","#d6921b","#fff0a0","#e2960d");
    // Open handles, fluted bowl and a stepped plinth.
    for (const sign of [-1,1]) {
        g.save(); g.scale(sign,1);
        g.beginPath(); g.moveTo(48,-66); g.lineTo(82,-66);
        g.bezierCurveTo(82,-20,59,-6,30,-1);
        g.strokeStyle=edge; g.lineWidth=10; g.lineJoin="round"; g.stroke();
        g.restore();
    }
    g.fillStyle=metal;
    g.beginPath(); g.moveTo(-58,-79);
    g.bezierCurveTo(-54,-20,-46,5,-13,19);
    g.quadraticCurveTo(-5,47,-33,57);
    g.lineTo(33,57); g.quadraticCurveTo(5,47,13,19);
    g.bezierCurveTo(46,5,54,-20,58,-79);
    g.closePath(); g.fill();
    p.box(-63,-86,126,11,edge,5);
    p.box(-18,16,36,7,edge,3);
    p.box(-38,54,76,9,edge,4);
    p.box(-47,63,94,20,"#101933",3);
    p.box(-34,67,68,11,metal,2);
    p.box(-52,82,104,7,edge,2);
    const points=[];
    for(let i=0;i<10;i++){
        const angle=i*Math.PI/5, r=i%2?10:23;
        points.push(r*Math.sin(angle),-34-r*Math.cos(angle));
    }
    arena.shape(g,"#7b400b",...points);
    g.restore();
}

async function potmImage(summary, avatar = null) {
    if (!canvas || !summary.potm) return null;
    const {id,stats:st}=summary.potm, player=summary.players[id], side=player.side;
    const team=theme(side), rows=[];
    if (st.balls || st.out || (!st.ballsBowled && !st.catches && summary.innings.some(i=>i.batted.includes(id)))) {
        rows.push([["RUNS",st.runs+(st.out?"":"*")],["BALLS",st.balls],["STRIKE RATE",st.balls?f.strikeRate(st.runs,st.balls):"–"]]);
    }
    if (st.ballsBowled) rows.push([["BOWLING",st.wickets+"-"+st.runsConceded],["OVERS",f.overs(st.ballsBowled)],["ECONOMY",(st.runsConceded*6/st.ballsBowled).toFixed(2)]]);
    const fieldOnly=!rows.length;
    if (fieldOnly) rows.push([["CATCHES",st.catches || 0]]);
    const rowH=rows.length===1?166:136, top=252;
    const p=page(top+rowH*rows.length+6,W,true), {g}=p;
    let portrait=null;
    if (avatar && !player.isBot) {
        try { portrait=await canvas.loadImage(avatar); } catch { /* The trophy works on its own. */ }
    }

    p.box(0,0,W,top,arena.gradient(g,0,0,W,0,"#112f68","#08132d","#050c21","#102b56"),0);
    const gold=arena.gradient(g,0,0,W,0,"#c28a23","#fff2a9","#e2a436","#fff7ba");
    p.box(0,0,W,6,gold,0);
    g.save(); g.beginPath(); g.rect(0,6,W,top-6); g.clip();
    g.translate(123,128);
    for(let i=0;i<64;i++){
        g.rotate(Math.PI/32);
        arena.shape(g,i%2?"#ffe58210":"#b6dcff0b",0,0,190,-5,190,5);
    }
    for(const radius of [108,115,146]) {
        g.beginPath(); g.arc(0,0,radius,0,2*Math.PI);
        g.strokeStyle=radius===108?"#ffe49a96":"#ffffff2e"; g.lineWidth=2; g.stroke();
    }
    g.restore();
    trophy(p,123,128);
    const start=265, max=portrait?417:590;
    brand(g,start,13,60);
    p.label("PLAYER OF THE MATCH",start+130,59,{size:41,color:"#ffdb71",max:max-130,min:28});
    p.box(start,83,max,2,gold,0);
    p.player(player.name.toUpperCase(),start,165,{font:"MW Score",size:89,min:51,max,isBot:player.isBot});
    if (portrait) {
        const cx=780, cy=96, r=72;
        p.dot(cx,cy,r,INK.panel,"#ffdd7a");
        g.save(); g.beginPath(); g.arc(cx,cy,r,0,Math.PI*2); g.clip();
        const size=Math.min(portrait.width,portrait.height);
        g.drawImage(portrait,(portrait.width-size)/2,(portrait.height-size)/2,size,size,cx-r,cy-r,r*2,r*2);
        g.restore();
    }
    arena.shape(g,arena.gradient(g,0,185,0,top,...team.gradient),251,187,W,187,W,top,220,top);
    const catches=st.catches && !fieldOnly;
    headline(p,summary.teams[side].toUpperCase(),start,234,42,catches?378:590,{color:team.ink});
    if (catches) {
        p.box(666,198,2,43,team.ink+"66",0);
        headline(p,st.catches===1?"1 CATCH":st.catches+" CATCHES",856,233,36,172,{...right,color:team.ink});
    }

    rows.forEach((stats,i)=>{
        const y=top+i*rowH;
        p.box(0,y,W,rowH,arena.gradient(g,0,y,0,y+rowH,"#14264b","#070f26"),0);
        p.box(0,y,W,2,"#52709a",0);
        stats.forEach(([label,value],j)=>{
            const width=W/stats.length, cx=(j+.5)*width;
            if(j) p.box(j*width,y+22,2,rowH-44,"#56709a",0);
            p.label(label,cx,y+42,{...middle,size:33,color:"#d1e1ff"});
            headline(p,value,cx,y+rowH-20,rowH-57,width-26,{...middle,color:j?INK.text:"#ffdc70"});
        });
    });
    p.box(0,top+rowH*rows.length,W,6,gold,0);
    return p.done();
}

async function profileImage(user, c, scope = "all", avatar = null) {
    if (!canvas || !c?.matches) return null;
    const p=page(786,W,true), {g}=p;
    const band=(x,y,w,h,...stops)=>p.box(x,y,w,h,arena.gradient(g,x,y,x+w,y,...stops),0);
    band(0,0,W,149,"#142451","#0a1230","#1c4083");
    for(let i=0;i<8;i++) {
        const x=565+i*12;
        arena.shape(g,"#ffffff0c",x,0,x+4,0,x-92,149,x-96,149);
    }
    band(0,0,W,6,INK.A,"#ffdb76",INK.B);
    let portrait;
    if (avatar) {
        try { portrait=await canvas.loadImage(Buffer.from(avatar)); } catch { /* Use initials. */ }
    }
    g.save();
    g.beginPath();
    g.arc(74,77,53,0,2*Math.PI);
    g.fillStyle="#214787";
    g.fill();
    g.lineWidth=6;
    g.strokeStyle=INK.gold;
    g.stroke();
    g.clip();
    if (portrait) g.drawImage(portrait,21,24,106,106);
    else {
        const initials=user.name.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join("");
        headline(p,initials.toUpperCase(),74,97,58,88,{...middle,color:INK.text});
    }
    g.restore();
    brand(g,150,6,55);
    const season=c.season;
    const scopeLabel=scope==="all"?"ALL MATCHES":scope.toUpperCase();
    p.label(scopeLabel+(season?.rank?"   /   SEASON #"+season.rank:""),260,45,{size:31,max:294,min:20,color:INK.gold});
    p.player(user.name.toUpperCase(),148,122,{font:"MW Score",size:75,min:44,max:395});
    p.label("FORM   /   LATEST FIRST",W-22,50,{...right,size:28});
    const colors={W:"#61edbd",L:"#ff8ea0",T:"#ffda66"};
    c.form.slice(0,5).forEach(({outcome},i)=>{
        const x=W-22-(Math.min(5,c.form.length)-i)*59+6;
        p.box(x,70,53,54,colors[outcome] || INK.soft,9);
        headline(p,outcome,x+26,111,41,46,{...middle,color:INK.bg});
    });
    const metrics=[["MATCHES",c.matches],["WON",c.wins],["LOST",c.losses],["TIED",c.ties],["WIN RATE",Math.round(100*c.wins/c.matches)+"%"]];
    metrics.forEach(([label,value],i)=>{
        const x=88+i*176;
        p.label(label,x,189,{...middle,size:30});
        headline(p,value,x,251,62,164,{...middle,color:[INK.text,colors.W,colors.L,colors.T,INK.text][i]});
        if(i) p.box(x-89,173,2,76,INK.line,0);
    });
    let x=0;
    for(const [n,ink] of [[c.wins,colors.W],[c.losses,colors.L],[c.ties,colors.T]]) {
        const width=W*n/c.matches;
        if(width) p.box(x,271,width,7,ink,0);
        x+=width;
    }
    f.careerFigures(c).forEach(({title,metric,value,rows},i)=>{
        const x=i*444, palette=i?blue:crimson;
        band(x,289,436,114,palette.gradient[1],palette.gradient[0]);
        const place=i?season?.bowlRank:season?.batRank;
        p.label(title.toUpperCase()+(place?"  #"+place:""),x+18,333,{size:35,max:188,min:22,color:INK.text});
        p.label(metric.toUpperCase(),x+18,382,{size:30,color:"#e6eeff"});
        headline(p,value,x+418,375,84,222,right);
        rows.forEach(([label,v],j)=>{
            const y=403+j*53;
            p.box(x,y,436,53,j%2?"#101b39":"#152348",0);
            p.label(label,x+18,y+38,{size:34});
            headline(p,v,x+418,y+39,38,170,right);
        });
    });
    band(0,678,W,108,"#132952","#0f1a36","#132952");
    [["CATCHES",c.catches],["DROPS",c.drops],["WIN STREAK",c.streak],["POTM AWARDS",c.potm]].forEach(([label,value],i)=>{
        const x=110+i*220;
        p.label(label,x,717,{...middle,size:30});
        headline(p,value,x,770,52,196,{...middle,color:i===3?INK.gold:INK.text});
    });
    return p.done();
}

module.exports = { lobbyImage, liveImage, wicketImage, emojiImage, profileImage, available: () => Boolean(canvas), resultImage, inningsImage, bowlingImage, statsImage, potmImage };
