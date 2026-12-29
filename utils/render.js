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
const W = 880, PAD = 36, IN = 24, INNER = W - PAD * 2;
const INK = { bg: "#081823", panel: "#102634", raised: "#193747", line: "#2B4756", text: "#F2FAFE", soft: "#A6C0CD", A: "#4AB7FF", B: "#FFAC59", gold: "#88F4BB" };
const FALLBACK = '"Segoe UI", "Noto Sans", "Noto Sans CJK SC", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

function page(height, width = W, plain = false) {
    const cv = canvas.createCanvas(width, Math.ceil(height)), g = cv.getContext("2d");
    if (plain) { g.fillStyle = INK.bg; g.fillRect(0, 0, width, height); }
    else {
    const wash = g.createLinearGradient(0,0,W,260);
    wash.addColorStop(0,"#0D2F38");
    wash.addColorStop(1,INK.bg);
    g.fillStyle = wash;
    g.fillRect(0, 0, W, height);
    g.fillStyle = INK.gold;
    g.fillRect(0,0,196,6);
    for (let i=0;i<9;i++) {
        g.fillStyle = "rgba(136,244,187,0.055)";
        const x = W - 240 + i*32;
        g.beginPath(); g.moveTo(x,0); g.lineTo(x+13,0); g.lineTo(x-65,130); g.lineTo(x-78,130); g.fill();
    }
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
            let chars = [...String(value)], shown = String(value);
            while (g.measureText(shown).width > max && chars.length > 1) {
                chars = chars.slice(0, -1);
                shown = `${chars.join("").trimEnd()}…`;
            }
            g.fillText(shown, x, y);
            return g.measureText(shown).width;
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
// Every fact has one fixed place: the score top left, the last two numbers top right,
// then batters and bowler in the same three columns, then six balls.
// ------------------------------------

const boards = new WeakMap(); // the same picture is reused until something on it changes

function liveImage(b, inn) {
    if (!canvas) return null;
    const key = JSON.stringify(b), hit = boards.get(inn);
    if (hit?.key === key) return hit.png;

    const w = 800, L = 36, R = w - 36, team = INK[b.side], alert = "#FFCF35";
    const band = b.catching ? "CATCH CHANCE" : b.need;
    const top = 306, rowH = 72, rowsY = top + (band ? 98 : 0), overY = rowsY + b.rows.length * rowH + 20;
    const p = page(overY + 122, w, true), { g } = p;

    // Team, overs, score
    p.box(L, 36, 26, 26, team, 6);
    p.text(b.team, L + 42, 63, { font: "MW Score", size: 44, min: 30, max: 450 });
    p.label(b.label, R, 61, { size: 32, align: "right" });
    const scoreW = p.text(b.score, L - 4, 228, { font: "MW Score", size: 178, max: 470 });
    p.text(`${b.overs} / ${b.of} overs`, L, 282, { font: "MW Strong", size: 36, color: INK.soft });

    // What each side played last ball
    if (b.played) {
        const { bat, bowl, tag } = b.played, box = 118, gap = 18, x2 = R - box, x1 = x2 - gap - box;
        const edge = tag === "OUT" ? "#FF5A5F" : tag ? alert : null;
        [[x1, "BAT", bat], [x2, "BOWL", bowl]].forEach(([x, name, n]) => {
            if (edge) p.box(x - 5, 119, box + 10, box + 10, edge, 21);
            p.box(x, 124, box, box, INK.raised, 16);
            p.text(n, x + box / 2, 215, { font: "MW Score", size: 92, align: "center" });
            p.label(name, x + box / 2, 111, { size: 28, align: "center" });
        });
        const text = tag || (b.played.bat ? `+${b.played.bat}` : "NO RUN");
        p.text(text, (x1 + R) / 2, 284, { font: "MW Score", size: 40, align: "center", color: edge || INK.text });
    }

    // The one thing that matters most right now
    if (band) {
        p.box(L, top, R - L, 78, b.catching ? alert : team, 14);
        p.text(band, w / 2, top + 57, { font: "MW Score", size: 50, align: "center", color: "#071C2B", max: R - L - 40, min: 34 });
    }

    // Batters and bowler
    const rows = b.catching ? [b.rows[0], { tag: "FIELD", name: b.catching, big: "", small: "" }, ...b.rows.slice(1).filter(x => x.tag === "BOWL")].slice(0, b.rows.length) : b.rows;
    rows.forEach((row, i) => {
        const y = rowsY + i * rowH, strong = Boolean(row.tag), ink = strong ? INK.text : INK.soft;
        if (row.on) p.box(L, y + 3, R - L, rowH - 6, INK.raised, 12);
        p.label(row.tag, L + 20, y + 49, { size: 32, color: row.tag === "BOWL" ? INK.soft : row.tag === "FIELD" ? alert : team });
        p.text(row.name, L + 124, y + 50, { font: strong ? "MW Strong" : "MW Body", size: 40, min: 30, max: 340, color: row.open ? alert : ink });
        p.text(row.big, R - 138, y + 53, { font: "MW Score", size: 50, align: "right", color: ink });
        p.text(row.small, R - 20, y + 50, { size: 32, align: "right", color: INK.soft });
    });

    // Six balls, always in the same six places
    p.rule(L, overY, R - L);
    for (let i = 0; i < 6; i++) {
        const cx = L + 38 + i * 88, cy = overY + 62, mark = b.over.marks[i];
        if (mark !== undefined) g.drawImage(badge(mark, 76), cx - 38, cy - 38);
        else { g.strokeStyle = INK.line; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.stroke(); }
    }
    p.label(b.over.title, R, overY + 48, { size: 28, align: "right" });
    p.text(b.over.total || "0 runs", R, overY + 92, { font: "MW Strong", size: 36, align: "right" });

    const png = p.done();
    boards.set(inn, { key, png });
    return png;
}

// ------------------------------------
// WICKET
// ------------------------------------

function wicketImage(w) {
    if (!canvas) return null;
    const p = page(420, 800, true), { g } = p, red = "#C8202F", white = "#FFFFFF";
    g.fillStyle = red;
    g.fillRect(0, 0, 800, 330);

    // Picture on the right
    g.save();
    g.beginPath(); g.rect(480, 0, 320, 330); g.clip();
    // A white cricket ball: one straight seam with a row of stitches either side
    const ball = (x, y, r) => {
        g.save(); g.translate(x, y); g.rotate(0.5);
        g.fillStyle = "#FFF6E6"; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.clip();
        g.strokeStyle = "#15323F"; g.lineWidth = r * 0.09;
        g.beginPath(); g.moveTo(0, -r); g.lineTo(0, r); g.stroke();
        g.setLineDash([r * 0.13, r * 0.13]);
        for (const dx of [-0.2, 0.2]) { g.beginPath(); g.moveTo(dx * r, -r); g.lineTo(dx * r, r); g.stroke(); }
        g.restore();
    };
    const streaks = (x, y, angle) => {
        g.save(); g.translate(x, y); g.rotate(angle); g.fillStyle = "rgba(255,255,255,0.35)";
        [[-20, 90], [0, 130], [20, 80]].forEach(([dy, len]) => { g.beginPath(); g.roundRect(-len - 44, dy - 4, len, 8, 4); g.fill(); });
        g.restore();
    };
    if (w.kind === "BOWLED") {
        const stick = (x, y, angle, len, thick) => { g.save(); g.translate(x, y); g.rotate(angle); g.fillStyle = white; g.beginPath(); g.roundRect(-thick / 2, -len, thick, len, thick / 2); g.fill(); g.restore(); };
        stick(580, 330, -0.36, 190, 20);
        stick(640, 336, 0.05, 200, 20);
        stick(700, 330, 0.42, 190, 20);
        stick(560, 96, 1.1, 58, 12);
        stick(716, 74, -0.8, 58, 12);
        streaks(628, 118, 0.5);
        ball(634, 122, 30);
    } else if (w.kind === "CAUGHT") {
        // Two cupped hands under the ball
        g.fillStyle = white;
        for (const side of [-1, 1]) {
            g.save(); g.translate(640, 0); g.scale(side, 1);
            g.beginPath(); g.moveTo(6, 262);
            g.bezierCurveTo(60, 262, 88, 226, 96, 176);
            g.bezierCurveTo(100, 150, 134, 154, 130, 184);
            g.bezierCurveTo(124, 244, 104, 286, 74, 306); g.lineTo(74, 340); g.lineTo(6, 340); g.closePath(); g.fill();
            g.restore();
        }
        g.fillStyle = red; g.fillRect(637, 262, 6, 78);
        streaks(640, 172, Math.PI / 2);
        ball(640, 190, 46);
    } else {
        g.strokeStyle = white; g.lineWidth = 18; g.lineCap = "round";
        g.beginPath(); g.arc(640, 170, 98, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(640, 108); g.lineTo(640, 170); g.lineTo(684, 196); g.stroke();
    }
    g.restore();

    p.text("OUT!", 32, 168, { font: "MW Score", size: 176, color: white });
    p.text(w.name, 36, 238, { font: "MW Score", size: 58, min: 36, max: 440, color: white });
    const runs = p.text(w.runs, 36, 304, { font: "MW Score", size: 58, color: white });
    p.text(`off ${w.balls}`, 36 + runs + 14, 304, { font: "MW Strong", size: 38, color: white });

    p.text(w.how, 36, 389, { font: "MW Strong", size: 38, min: 26, max: 470 });
    const sw = p.text(w.score, 764, 393, { font: "MW Score", size: 54, align: "right" });
    p.box(764 - sw - 42, 359, 24, 24, INK[w.side], 6);
    return p.done();
}

// Full match summary and run chart.
function resultImage(summary, { chart = false } = {}) {
    if (!canvas) return null;
    const top = 140, ph = 404, cy = top + ph + 20, ch = 286;
    const p = page(chart ? cy + ch + PAD : top + ph + PAD), { g } = p, who = whoIn(summary);

    p.label(`${summary.superOver ? "SUPER OVER" : `${summary.live ? "LIVE" : "FULL TIME"}  /  ${f.plural(summary.overs, "over").toUpperCase()}`}`, PAD, 58, { size: 26 });
    p.label("MID WICKET", PAD + INNER,58,{align:"right",color:INK.gold,size:26});
    p.text(summary.result || "Match in progress", PAD, 110, { font: "MW Score", size: 50, min: 32, max: INNER });

    const pw = (INNER - 20) / 2;
    summary.innings.slice(0, 2).forEach((inn, i) => {
        const x = PAD + i * (pw + 20);
        p.box(x, top, pw, ph, INK.panel);
        p.box(x + IN, top + 26, 20, 20, INK[inn.batting], 5);
        p.text(summary.teams[inn.batting], x + 56, top + 47, { font: "MW Strong", size: 32, min: 22, max: pw - 80 });
        p.text(`${inn.score}/${inn.wickets}`, x + IN - 2, top + 146, { font: "MW Score", size: 100 });
        p.text(`${f.overs(inn.balls)} ov`, x + pw - IN, top + 144, { size: 28, color: INK.soft, align: "right" });

        const bats = [...inn.batted].sort((a, b) => inn.stats[b].runs - inn.stats[a].runs || inn.stats[a].balls - inn.stats[b].balls).slice(0, 2);
        const bowls = inn.bowlers.filter(id => inn.stats[id].ballsBowled)
            .sort((a, b) => inn.stats[b].wickets - inn.stats[a].wickets || inn.stats[a].runsConceded - inn.stats[b].runsConceded).slice(0, 2);
        const list = (ids, y, value) => {
            p.rule(x + IN, y, pw - IN * 2);
            ids.forEach((id, n) => {
                p.text(who(id), x + IN, y + 42 + n * 44, { size: 30, min: 24, max: pw - 170 });
                p.text(value(inn.stats[id]), x + pw - IN, y + 43 + n * 44, { font: "MW Score", size: 36, align: "right" });
            });
        };
        list(bats, top + 176, st => `${st.runs}${st.out ? "" : "*"}`);
        list(bowls, top + 290, st => `${st.wickets}-${st.runsConceded}`);
    });

    if (summary.innings.length === 1) {
        const inn = summary.innings[0], x = PAD + pw + 20, left = 6*summary.overs - inn.balls;
        p.box(x,top,pw,ph,INK.panel);
        p.label(summary.mode === "chase" ? "TARGET  /  " + summary.target : "INNINGS SNAPSHOT",x+IN,top+44,{color:INK.gold,size:24});
        const recent = inn.worm.slice(-6);
        const rows = [["RUN RATE",f.economy(inn.score,inn.balls)],
            ["BALLS LEFT",left],["LAST " + recent.length + " BALLS", (inn.score-(inn.worm.at(-7)?.s || 0))+" runs"],
            [inn.solo ? "WICKETS" : "PARTNERSHIP",inn.solo ? inn.wickets : inn.partnership.runs + " (" + inn.partnership.balls + ")"]];
        rows.forEach(([key,v],i) => {
            const y = top+82+i*76;
            p.rule(x+IN,y,pw-IN*2);
            p.label(key,x+IN,y+47);
            p.text(v,x+pw-IN,y+50,{align:"right",font:"MW Score",size:36});
        });
    }
    if (!chart) return p.done();
    // Runs over time, one line per team
    p.box(PAD, cy, INNER, ch, INK.panel);
    p.label("TOTAL RUNS BY OVER", PAD + IN, cy + 38);
    p.text("Dots are wickets", PAD + INNER - IN, cy + 38, { size: 20, color: INK.soft, align: "right" });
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
        g.strokeStyle = INK[inn.batting];
        g.lineWidth = 3;
        g.lineJoin = g.lineCap = "round";
        g.beginPath();
        g.moveTo(X(0), Y(0));
        inn.worm.forEach((q, i) => g.lineTo(X(i + 1), Y(q.s)));
        g.stroke();
        inn.worm.forEach((q, i) => { if (q.w) p.dot(X(i + 1), Y(q.s), 5, INK[inn.batting]); });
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
        p.box(lx, e.y - 7, 14, 14, INK[e.inn.batting], 3);
        p.text(summary.teams[e.inn.batting], lx + 22, e.y + 7, { font: "MW Strong", size: 20, max: PAD + INNER - 20 - lx - 22 });
    }
    return p.done();
}

// ------------------------------------
// ONE INNINGS
// ------------------------------------

function inningsImage(summary, index) {
    if (!canvas) return null;
    const inn = summary.innings[index], who = whoIn(summary), color = INK[inn.batting];
    const current = summary.live && index === summary.innings.length - 1;
    const bowlers = inn.bowlers.filter(id => inn.stats[id].ballsBowled);
    const x = PAD + IN, right = PAD + INNER - IN, wide = INNER - IN * 2, gap = 18, head = 176;
    const batRow = 78, bowlRow = 60;
    const batH = 70 + inn.batted.length * batRow + 10, bowlH = 70 + Math.max(1, bowlers.length) * bowlRow + 10;
    const p = page(78 + head + gap + batH + gap + bowlH + PAD);
    const title = summary.superOver ? "SUPER OVER" : summary.mode === "chase" ? "CHASE" : `${index === 0 ? "FIRST" : "SECOND"} INNINGS`;
    p.label(title, PAD, 58, { size: 32 });
    if (current) p.label("LIVE", PAD + INNER, 58, { size: 32, color: INK.gold, align: "right" });
    let y = 78;

    p.box(PAD, y, INNER, head, INK.panel);
    const score = `${inn.score}/${inn.wickets}`, scoreW = p.width(score, "MW Score", 132);
    p.text(score, right, y + 136, { font: "MW Score", size: 132, align: "right" });
    p.box(x, y + 42, 26, 26, color, 6);
    p.text(summary.teams[inn.batting], x + 42, y + 72, { font: "MW Score", size: 48, min: 30, max: wide - scoreW - 66 });
    p.text(`${f.overs(inn.balls)} / ${summary.overs} overs`, x, y + 132, { font: "MW Strong", size: 34, color: INK.soft });
    y += head + gap;

    const c1 = right - 120, c2 = right;
    p.box(PAD, y, INNER, batH, INK.panel);
    p.label("BATTING", x, y + 48, { size: 30, color });
    p.label("RUNS", c1, y + 48, { size: 28, align: "right" });
    p.label("BALLS", c2, y + 48, { size: 28, align: "right" });
    let row = y + 70;
    for (const id of inn.batted) {
        const st = inn.stats[id], here = current && (id === inn.striker || id === inn.nonStriker);
        const retired = current && !st.out && !here;
        p.rule(x, row, wide);
        p.text(who(id), x, row + 38, { font: "MW Strong", size: 36, min: 28, max: 500 });
        p.text(st.dismissal || (here ? "batting" : retired ? "retired" : "not out"), x, row + 66, { size: 24, color: st.out ? INK.soft : INK.gold, max: 500 });
        p.text(`${st.runs}${st.out ? "" : "*"}`, c1 + (st.out ? 0 : p.width("*", "MW Score", 48)), row + 56, { font: "MW Score", size: 48, align: "right" });
        p.text(st.balls, c2, row + 54, { size: 34, color: INK.soft, align: "right" });
        row += batRow;
    }
    y += batH + gap;

    const b1 = right - 250, b2 = right - 120;
    p.box(PAD, y, INNER, bowlH, INK.panel);
    p.label("BOWLING", x, y + 48, { size: 30, color: INK[inn.bowling] });
    [["WKTS", b1], ["RUNS", b2], ["OVERS", right]].forEach(([t, cx]) => p.label(t, cx, y + 48, { size: 28, align: "right" }));
    row = y + 70;
    if (!bowlers.length) p.text("No balls bowled yet", x, row + 40, { size: 30, color: INK.soft });
    for (const id of bowlers) {
        const st = inn.stats[id];
        p.rule(x, row, wide);
        p.text(who(id), x, row + 42, { font: "MW Strong", size: 34, min: 26, max: 400 });
        p.text(st.wickets, b1, row + 45, { font: "MW Score", size: 44, align: "right" });
        p.text(st.runsConceded, b2, row + 43, { size: 34, align: "right" });
        p.text(f.overs(st.ballsBowled), right, row + 43, { size: 34, color: INK.soft, align: "right" });
        row += bowlRow;
    }
    return p.done();
}

// ------------------------------------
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
    const rowH = 56, height = t => 78 + t.rows.length * rowH + 10;
    const p = page(112 + teams.reduce((s, t) => s + height(t) + 18, 0) + PAD - 18);
    const x = PAD + IN, right = PAD + INNER - IN, wide = INNER - IN * 2, cols = [["RUNS", right - 300], ["BOWLING", right - 128], ["CATCHES", right]];
    p.text("PLAYER STATS", PAD, 80, { font: "MW Score", size: 54 });
    if (summary.live) p.label("LIVE", PAD + INNER, 76, { size: 32, color: INK.gold, align: "right" });

    let y = 112;
    for (const team of teams) {
        p.box(PAD, y, INNER, height(team), INK.panel);
        p.box(x, y + 28, 22, 22, INK[team.side], 5);
        p.text(summary.teams[team.side], x + 36, y + 53, { font: "MW Score", size: 38, min: 24, max: 300 });
        for (const [label, cx] of cols) p.label(label, cx, y + 52, { size: 28, align: "right" });
        let row = y + 78;
        for (const { id, st } of team.rows) {
            const star = summary.potm?.id === id;
            p.rule(x, row, wide);
            p.text(`${star ? "★ " : ""}${whoIn(summary)(id)}`, x, row + 40, { font: "MW Strong", size: 32, min: 25, max: 330, color: star ? INK.gold : INK.text });
            const values = [
                summary.innings.some(i => i.batted.includes(id)) ? `${st.runs}${st.out ? "" : "*"} (${st.balls})` : "–",
                st.ballsBowled ? `${st.wickets}-${st.runsConceded}` : "–", st.catches || "–"
            ];
            values.forEach((v, i) => p.text(v, cols[i][1], row + 41, { font: "MW Score", size: 36, align: "right", color: v === "–" ? INK.line : INK.text }));
            row += rowH;
        }
        y += height(team) + 18;
    }
    return p.done();
}

// ------------------------------------
// PLAYER OF THE MATCH
// ------------------------------------

async function potmImage(summary, avatar = null) {
    if (!canvas || !summary.potm) return null;
    const { id, stats: st } = summary.potm, player = summary.players[id], color = INK[player.side];
    const p = page(436), { g } = p;
    p.box(PAD, PAD, INNER, 436 - PAD * 2, INK.panel);

    // Picture, or initials
    const cx = PAD + 122, cy = PAD + 122, r = 78;
    g.fillStyle = INK.gold; g.beginPath(); g.arc(cx, cy, r + 5, 0, Math.PI * 2); g.fill();
    g.fillStyle = INK.raised; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    let picture = null;
    if (avatar) try { picture = await canvas.loadImage(avatar); } catch { /* initials it is */ }
    if (picture) {
        g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
        g.drawImage(picture, cx - r, cy - r, r * 2, r * 2);
        g.restore();
    } else {
        const words = player.name.split(/[\s_]+/).filter(Boolean);
        const initials = ((words[0]?.[0] || "?") + (words.length > 1 ? [...words.at(-1)][0] : "")).toUpperCase();
        p.text(initials, cx, cy + 25, { font: "MW Score", size: 72, align: "center" });
    }

    const x = PAD + 236, max = PAD + INNER - IN - x;
    p.label("PLAYER OF THE MATCH", x, PAD + 76, { size: 26, color: INK.gold });
    p.text(player.name, x, PAD + 142, { font: "MW Score", size: 66, min: 40, max });
    p.box(x, PAD + 168, 18, 18, color, 5);
    p.text(summary.teams[player.side], x + 30, PAD + 186, { size: 25, color: INK.soft, max: max - 30 });

    // What they did
    const batted = summary.innings.some(i => i.batted.includes(id));
    const tiles = [];
    if (batted) tiles.push(["RUNS", `${st.runs}${st.out ? "" : "*"}`, `off ${f.plural(st.balls, "ball")}`]);
    if (st.ballsBowled) tiles.push(["BOWLING", `${st.wickets}-${st.runsConceded}`, `${f.overs(st.ballsBowled)} overs`]);
    if (st.catches) tiles.push(["CATCHES", String(st.catches), st.drops ? `${st.drops} dropped` : ""]);
    const ty = PAD + 232, th = 108, gap = 12, tw = (INNER - IN * 2 - gap * (tiles.length - 1)) / tiles.length;
    tiles.forEach(([label, big, small], i) => {
        const tx = PAD + IN + i * (tw + gap);
        p.box(tx, ty, tw, th, INK.raised, 10);
        p.text(big, tx + 18, ty + 88, { font: "MW Score", size: 84, min: 50, max: tw - 150 });
        p.label(label, tx + tw - 18, ty + 46, { size: 28, color: INK.gold, align: "right" });
        p.text(small, tx + tw - 18, ty + 86, { size: 24, min: 18, color: INK.soft, align: "right", max: 150 });
    });
    return p.done();
}

function profileImage(user, c, scope) {
    if (!canvas) return null;
    const p = page(402);
    p.label("MID WICKET   /   " + scope.toUpperCase() + "   /   PLAYER FORM",PAD,52,{size:24,color:INK.gold});
    p.text(user.name,PAD,117,{font:"MW Score",size:62,min:38,max:500});
    p.label("LATEST FIRST",W-PAD,52,{align:"right"});
    c.form.forEach((game,i) => {
        const x = W-PAD-232+i*48;
        p.box(x,79,40,40,({W:INK.gold,L:"#FF958D",T:INK.soft})[game.outcome],20);
        p.text(game.outcome,x+20,108,{align:"center",size:26,font:"MW Score",color:INK.bg});
    });
    const tiles = [["RUNS",c.runs],["WICKETS",c.wickets],["CATCHES",c.catches],["WIN RATE",Math.round(c.wins*100/c.matches)+"%"]];
    tiles.forEach(([label,n],i) => {
        const x = PAD + i*205;
        p.box(x,151,193,133,INK.panel);
        p.label(label,x+20,190);
        p.text(n,x+20,259,{font:"MW Score",size:66,max:154});
    });
    p.label(c.matches + " PLAYED   /   " + c.streak + " WIN STREAK   /   " + c.potm + " MATCH AWARDS",PAD,326,{size:24,color:INK.gold});
    p.text(c.badges.join("   •   ") || "Your first badge is within reach",PAD,367,{max:INNER,size:25,min:20});
    return p.done();
}

module.exports = { liveImage, wicketImage, emojiImage, profileImage, available: () => Boolean(canvas), resultImage, inningsImage, statsImage, potmImage };
