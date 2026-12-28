// Draws the scoreboards. Every function returns a PNG buffer, or null if the image
// library isn't installed, and the same information is then shown as text.
const path = require("node:path");
const f = require("./format");
const { totalsFor, pointsFor } = require("../systems/engine");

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

function page(height, width = W) {
    const cv = canvas.createCanvas(width, Math.ceil(height)), g = cv.getContext("2d");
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

/** Split items into lines no wider than `max`. */
function wrap(items, max, size, gap = 28) {
    const p = page(1), lines = [];
    let line = [], used = 0;
    for (const item of items) {
        const w = p.width(item, "MW Body", size);
        if (line.length && used + gap + w > max) { lines.push(line); line = []; used = 0; }
        used += (line.length ? gap : 0) + w;
        line.push({ item, w });
    }
    if (line.length) lines.push(line);
    return lines;
}
function drawLines(p, lines, x, y, size, step, gap = 28) {
    lines.forEach((line, n) => {
        let at = x;
        for (const { item, w } of line) { p.text(item, at, y + n * step, { size, color: INK.text }); at += w + gap; }
    });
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

const overCache = new WeakMap();
function overImage(inn) {
    const row = timeline.current(inn);
    if (!canvas || !row) return null;
    const key = timeline.alt(row);
    const hit = overCache.get(inn);
    if (hit?.key === key) return hit.png;
    const p = page(84,640);
    p.g.fillStyle = INK.panel;
    p.g.fillRect(0,0,640,84);
    p.label(row.title.toUpperCase(),18,53,{size:30,color:INK.gold});
    row.balls.forEach((mark,i)=>{
        p.g.drawImage(badge(mark,58),146 + 65*i,13);
    });
    p.label(row.total.toUpperCase(),622,53,{size:29,align:"right",color:INK.text});
    const png=p.done();
    overCache.set(inn,{key,png});
    return png;
}

// Full match summary and run chart.
function resultImage(summary) {
    if (!canvas) return null;
    const top = 140, ph = 404, cy = top + ph + 20, ch = 286;
    const p = page(cy + ch + PAD), { g } = p, who = whoIn(summary);

    p.label(`${summary.superOver ? "SUPER OVER" : `${summary.live ? "LIVE" : "FULL TIME"}  /  ${f.plural(summary.overs, "over").toUpperCase()}`}`, PAD, 58, { size: 26 });
    p.label("MID WICKET", PAD + INNER,58,{align:"right",color:INK.gold,size:26});
    p.text(summary.result || "Match in progress", PAD, 110, { font: "MW Score", size: 50, min: 32, max: INNER });

    const pw = (INNER - 20) / 2;
    summary.innings.slice(0, 2).forEach((inn, i) => {
        const x = PAD + i * (pw + 20);
        p.box(x, top, pw, ph, INK.panel);
        p.box(x + IN, top + 27, 16, 16, INK[inn.batting], 4);
        p.text(summary.teams[inn.batting], x + 50, top + 44, { font: "MW Strong", size: 28, min: 21, max: pw - 74 });
        p.text(`${inn.score}/${inn.wickets}`, x + IN, top + 108, { font: "MW Score", size: 66 });
        p.text(`${f.overs(inn.balls)} overs`, x + pw - IN, top + 106, { color: INK.soft, align: "right" });
        p.rule(x + IN, top + 126, pw - IN * 2);

        const bats = [...inn.batted].sort((a, b) => inn.stats[b].runs - inn.stats[a].runs || inn.stats[a].balls - inn.stats[b].balls).slice(0, 3);
        const bowls = inn.bowlers.filter(id => inn.stats[id].ballsBowled)
            .sort((a, b) => inn.stats[b].wickets - inn.stats[a].wickets || inn.stats[a].runsConceded - inn.stats[b].runsConceded).slice(0, 3);
        const list = (label, ids, y, main, extra) => {
            p.label(label, x + IN, y);
            ids.forEach((id, n) => {
                const line = y + 32 + n * 31;
                p.text(who(id), x + IN, line, { size: 25, max: pw - 192 });
                p.text(main(inn.stats[id]), x + pw - 88, line, { font: "MW Strong", size: 25, align: "right" });
                p.text(extra(inn.stats[id]), x + pw - IN, line, { size: 20, color: INK.soft, align: "right" });
            });
        };
        list("BATTING", bats, top + 158, st => `${st.runs}${st.out ? "" : "*"}`, st => `${st.balls} b`);
        list("BOWLING", bowls, top + 288, st => `${st.wickets}-${st.runsConceded}`, st => `${f.overs(st.ballsBowled)} ov`);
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
    const atCrease = id => current && (id === inn.striker || id === inn.nonStriker);
    const waiting = inn.order.filter(id => !inn.batted.includes(id));
    const bowlers = inn.bowlers.filter(id => inn.stats[id].ballsBowled);
    const x = PAD + IN, right = PAD + INNER - IN, wide = INNER - IN * 2;

    const waitLines = waiting.length ? wrap(waiting.map(id => f.clip(who(id), 22)), wide, 22) : [];
    const fowLines = inn.fow.length ? wrap(inn.fow.map(w => `${w.score}/${w.wicket}  ${f.clip(who(w.batterId), 16)} (${w.over})`), wide, 22) : [];
    const h = {
        head: 158,
        bat: 58 + inn.batted.length * 58 + (waitLines.length ? 48 + waitLines.length * 32 : 0) + 14,
        bowl: 58 + Math.max(1, bowlers.length) * 42 + 14,
        chart: 246,
        fow: fowLines.length ? 58 + fowLines.length * 34 + 8 : 0
    };
    const gap = 18;
    const p = page(78 + h.head + gap + h.bat + gap + h.bowl + gap + h.chart + (h.fow ? gap + h.fow : 0) + PAD), { g } = p;
    const title = summary.superOver ? "SUPER OVER" : `${index === 0 ? "FIRST" : "SECOND"} INNINGS`;
    p.label(`${summary.mode === "chase" ? "CHASE CHALLENGE" : title}  /  ${f.plural(summary.overs, "over").toUpperCase()}`, PAD, 56, { size: 26 });
    if (current) p.label("LIVE", PAD + INNER, 56, { size: 26, color: INK.gold, align: "right" });
    let y = 78;

    // Score
    p.box(PAD, y, INNER, h.head, INK.panel);
    const score = `${inn.score}/${inn.wickets}`, scoreW = p.width(score, "MW Score", 104);
    p.text(score, right, y + 114, { font: "MW Score", size: 104, align: "right" });
    p.box(x, y + 36, 20, 20, color, 5);
    p.text(summary.teams[inn.batting], x + 34, y + 58, { font: "MW Score", size: 42, min: 28, max: wide - scoreW - 60 });
    p.text(`${f.overs(inn.balls)} overs`, x, y + 98, { font: "MW Strong", size: 26 });
    const need = summary.target - inn.score;
    const note = inn.number === 2 && summary.target
        ? (need > 0 ? `Target ${summary.target}, ${current ? `${need} needed` : `${need} short`}` : `Chased down ${summary.target}`)
        : `Run rate ${f.economy(inn.score, inn.balls)}`;
    const best = [...inn.fow.map(w=>w.partnership),inn.partnership].filter(Boolean).sort((a,b)=>b.runs-a.runs)[0];
    const extra = !inn.solo && best ? "   /   Best stand " + best.runs + " (" + best.balls + ")" : "";
    p.text(note + extra, x, y + 130, { size: 23, min:18, max:wide-scoreW-12,color: INK.soft });
    y += h.head + gap;

    // Batting
    const col = [right - 292, right - 224, right - 160, right - 96, right];
    p.box(PAD, y, INNER, h.bat, INK.panel);
    p.label("BATTING", x, y + 38);
    ["R", "B", "4s", "6s", "SR"].forEach((t, i) => p.label(t, col[i], y + 38, { align: "right" }));
    let row = y + 54;
    for (const id of inn.batted) {
        const st = inn.stats[id], live = atCrease(id);
        p.rule(x, row, wide);
        p.text(who(id), x, row + 28, { font: "MW Strong", size: 26, max: col[0] - x - 70 });
        p.text(st.dismissal || (live ? (id === inn.striker ? "on strike" : "batting") : inn.afkBat?.[id] >= 3 && !st.out && current ? "retired" : "not out"),
            x, row + 50, { size: 19, color: st.out ? INK.soft : INK.gold, max: col[0] - x - 70 });
        p.text(`${st.runs}${st.out ? "" : "*"}`, col[0] + (st.out ? 0 : p.width("*", "MW Strong", 30)), row + 38, { font: "MW Strong", size: 30, align: "right" });
        [st.balls, st.fours, st.sixes, f.strikeRate(st.runs, st.balls)].forEach((v, i) => p.text(v, col[i + 1], row + 38, { size: 24, color: INK.soft, align: "right" }));
        row += 58;
    }
    if (waitLines.length) {
        p.rule(x, row, wide);
        p.label(current ? "YET TO BAT" : "DID NOT BAT", x, row + 34);
        drawLines(p, waitLines, x, row + 66, 22, 32);
    }
    y += h.bat + gap;

    // Bowling
    p.box(PAD, y, INNER, h.bowl, INK.panel);
    p.label("BOWLING", x, y + 38);
    const bc = [right - 292, right - 224, right - 160, right - 96, right];
    ["O", "M", "R", "W", "ECON"].forEach((t, i) => p.label(t, bc[i], y + 38, { align: "right" }));
    row = y + 54;
    if (!bowlers.length) p.text("No balls bowled yet", x, row + 30, { size: 23, color: INK.soft });
    for (const id of bowlers) {
        const st = inn.stats[id];
        p.rule(x, row, wide);
        p.text(who(id), x, row + 30, { font: "MW Strong", size: 25, max: bc[0] - x - 70 });
        [f.overs(st.ballsBowled), st.maidens, st.runsConceded, st.wickets, f.economy(st.runsConceded, st.ballsBowled)].forEach((v, i) =>
            p.text(v, bc[i], row + 30, { size: 25, align: "right", font: i === 3 ? "MW Strong" : "MW Body", color: i === 3 ? INK.text : INK.soft }));
        row += 42;
    }
    y += h.bowl + gap;

    // Runs in each over
    p.box(PAD, y, INNER, h.chart, INK.panel);
    p.label("RUNS IN EACH OVER", x, y + 38);
    p.text("Dots are wickets", right, y + 38, { size: 20, color: INK.soft, align: "right" });
    const byOver = [];
    inn.worm.forEach((q, i) => {
        const o = byOver[Math.floor(i / 6)] ||= { runs: 0, wickets: 0 };
        o.runs += q.s - (i ? inn.worm[i - 1].s : 0);
        o.wickets += q.w;
    });
    const base = y + h.chart - 46, plotH = h.chart - 128, x0 = x + 40, plotW = wide - 40;
    const most = Math.max(4, ...byOver.map(o => o.runs)), st = niceStep(most, 3), topRun = Math.ceil(most / st) * st;
    for (let r = 0; r <= topRun; r += st) {
        const ry = base - r / topRun * plotH;
        p.rule(x0, ry, plotW);
        p.text(r, x0 - 12, ry + 7, { size: 20, color: INK.soft, align: "right" });
    }
    const slot = plotW / summary.overs, bw = Math.min(24, slot - 4);
    for (let o = 0; o < summary.overs; o++) {
        const cx = x0 + slot * (o + 0.5);
        if (summary.overs <= 10 || o % 2 === 0) p.text(o + 1, cx, base + 28, { size: 20, color: INK.soft, align: "center" });
        const over = byOver[o];
        if (!over) continue;
        const bh = over.runs / topRun * plotH;
        if (bh) { g.fillStyle = color; g.beginPath(); g.roundRect(cx - bw / 2, base - bh, bw, bh, [4, 4, 0, 0]); g.fill(); }
        const across = Math.min(over.wickets, 3);
        for (let w = 0; w < over.wickets; w++) {
            const line = Math.floor(w / 3), inLine = Math.min(across, over.wickets - line * 3);
            p.dot(cx + (w % 3 - (inLine - 1) / 2) * 11, base - bh - 11 - line * 11, 4, INK.text);
        }
    }
    y += h.chart + gap;

    if (h.fow) {
        p.box(PAD, y, INNER, h.fow, INK.panel);
        p.label("FALL OF WICKETS", x, y + 38);
        drawLines(p, fowLines, x, y + 74, 22, 34);
    }
    return p.done();
}

// ------------------------------------
// EVERY PLAYER'S FIGURES
// ------------------------------------

function statsImage(summary) {
    if (!canvas) return null;
    const ids = Object.keys(summary.players);
    const teams = ["A", "B"].map(side => ({
        side,
        rows: ids.filter(id => summary.players[id].side === side)
            .map(id => { const st = totalsFor(summary.innings, id); return { id, st, points: pointsFor(st) }; })
            .sort((a, b) => b.points - a.points)
    }));
    const height = t => 104 + t.rows.length * 40 + 12;
    const p = page(112 + teams.reduce((s, t) => s + height(t) + 18, 0) + 30 + PAD - 18);
    const x = PAD + IN, right = PAD + INNER - IN, wide = INNER - IN * 2;
    p.text("Player stats", PAD, 78, { font: "MW Score", size: 50 });
    if (summary.live) p.label("LIVE", PAD + INNER, 76, { size: 26, color: INK.gold, align: "right" });

    // Right edge of each column
    const cols = [["RUNS", right - 446], ["SR", right - 378], ["4s", right - 330], ["6s", right - 282], ["WKTS", right - 196], ["OVERS", right - 122], ["CT", right - 72], ["PTS", right]];
    let y = 112;
    for (const team of teams) {
        const h = height(team);
        p.box(PAD, y, INNER, h, INK.panel);
        p.box(x, y + 24, 18, 18, INK[team.side], 5);
        p.text(summary.teams[team.side], x + 30, y + 44, { font: "MW Score", size: 34, max: wide - 40 });
        for (const [label, cx] of cols) p.label(label, cx, y + 84, { size: 19, align: "right" });
        let row = y + 98;
        for (const { id, st, points } of team.rows) {
            const star = summary.potm?.id === id;
            if (star) p.box(PAD + 10, row + 3, INNER - 20, 36, INK.raised, 8);
            else p.rule(x, row, wide);
            p.text(whoIn(summary)(id), x, row + 28, { font: "MW Strong", size: 23, max: 224, color: star ? INK.gold : INK.text });
            const batted = summary.innings.some(i => i.batted.includes(id));
            const values = [
                batted ? `${st.runs}${st.out ? "" : "*"} (${st.balls})` : "-",
                st.balls ? f.strikeRate(st.runs, st.balls) : "-",
                st.fours || "-", st.sixes || "-",
                st.ballsBowled ? `${st.wickets}-${st.runsConceded}` : "-",
                st.ballsBowled ? f.overs(st.ballsBowled) : "-",
                st.catches || "-", points
            ];
            values.forEach((v, i) => p.text(v, cols[i][1], row + 28, {
                size: 22, align: "right", font: [0, 4, 7].includes(i) ? "MW Strong" : "MW Body", color: v === "-" ? INK.line : [0, 4, 7].includes(i) ? INK.text : INK.soft
            }));
            row += 40;
        }
        y += h + 18;
    }
    p.text(`Points: 1 a run, 20 a wicket, 10 a catch.${summary.potm ? " Highlighted row = player of the match." : ""}`, PAD, y + 20, { size: 20, color: INK.soft });
    return p.done();
}

// ------------------------------------
// PLAYER OF THE MATCH
// ------------------------------------

async function potmImage(summary, avatar = null) {
    if (!canvas || !summary.potm) return null;
    const { id, stats: st, points } = summary.potm, player = summary.players[id], color = INK[player.side];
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

    // What they did, and what it was worth
    const batted = summary.innings.some(i => i.batted.includes(id));
    const tiles = [];
    if (batted) tiles.push(["RUNS", `${st.runs}${st.out ? "" : "*"}`, `${f.plural(st.balls, "ball")}, SR ${f.strikeRate(st.runs, st.balls)}`]);
    if (st.ballsBowled) tiles.push(["BOWLING", `${st.wickets}-${st.runsConceded}`, `${f.overs(st.ballsBowled)} overs`]);
    if (st.catches) tiles.push(["CATCHES", String(st.catches), st.drops ? `${st.drops} dropped` : "none dropped"]);
    tiles.push(["POINTS", String(points), "match total"]);
    const ty = PAD + 232, th = 108, gap = 12, tw = (INNER - IN * 2 - gap * (tiles.length - 1)) / tiles.length;
    tiles.forEach(([label, big, small], i) => {
        const tx = PAD + IN + i * (tw + gap);
        p.box(tx, ty, tw, th, INK.raised, 10);
        p.text(big, tx + 14, ty + 64, { font: "MW Score", size: 39, max:tw-28 });
        p.label(label, tx + 14, ty + 23, { size: 18, color: label === "POINTS" ? INK.gold : INK.soft });
        p.text(small, tx + 14, ty + 92, { size: 19, min:15, color: INK.soft, max: tw - 30 });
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

module.exports = { overImage, emojiImage, profileImage, available: () => Boolean(canvas), resultImage, inningsImage, statsImage, potmImage };
