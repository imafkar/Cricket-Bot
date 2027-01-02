// Draws the scoreboards. Every function returns an image buffer, or null if the image
// library isn't installed, and the same information is then shown as text.
const path = require("node:path");
const f = require("./format");
const { totalsFor } = require("../systems/engine");

/** Stays null if the image library is missing or CRICKET_TEXT_ONLY=1. Every draw function checks it. */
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
const { encode } = require("./encode");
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

/** Starts a canvas and returns drawing helpers: text fitting, player names, boxes and dots. */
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
        done: () => encode(cv),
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
                arena.shape(g,options.marker||INK.bot,cx-radius,cy,cx,cy-radius,cx+radius,cy,cx,cy+radius);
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

/** Looks up a player's name in a saved summary. */
const whoIn = summary => id => summary.players[id]?.name || "Unknown";
// OVER BALLS
// ------------------------------------

const timeline = require("./over");
const ballCache = new Map();
/** Draws one delivery as a cricket ball. Cached, because the same few marks repeat. */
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
/** PNG of a ball badge for use as an inline emoji. */
function emojiImage(mark) {
    return canvas && badge(mark).toBuffer("image/png");
}

// ------------------------------------
const { teamCode } = require("../systems/players");

/** "c Fielder  b Bowler" sharing one line. */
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

/** Legacy summaries can predate team abbreviations. */
const codeFor = (s, side) => s.codes?.[side] || teamCode(s.teams[side]||"Team "+side);
function leaders(inn) {
    const st=inn.stats;
    const bats=[...inn.batted].sort((a,b)=>st[b].runs-st[a].runs || st[a].balls-st[b].balls);
    const bowls=inn.bowlers.filter(id=>st[id].ballsBowled)
        .sort((a,b)=>st[b].wickets-st[a].wickets || st[a].runsConceded/st[a].ballsBowled-st[b].runsConceded/st[b].ballsBowled);
    return {bats, bowls};
}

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
/** Every player's runs, figures and catches. */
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
        p.box(PAD, y, INNER, 78, broadcast.palette(summary.theme)[team.side], 0);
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

/** Vector trophy, so no image file is needed. */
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

/** portrait.js needs canvas, so it is only loaded when images work. */
const {profileImage,leaderboardImage}=canvas?require("./portrait"):{
    profileImage:()=>null,leaderboardImage:()=>null
};

const broadcast=require("./broadcast");
const matchCards=canvas?broadcast.renderer({canvas,page,leaders,overBars,drawCatch,trophy,codeFor}):
    Object.fromEntries(["lobby","live","wicket","result","innings","bowling","potm"].map(k=>[k+"Image",()=>null]));
module.exports = { leaderboardImage, emojiImage, profileImage, available: () => Boolean(canvas), statsImage,...matchCards };
