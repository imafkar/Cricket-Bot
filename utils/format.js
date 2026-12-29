// Rendering workers only need numeric formatters. Load Discord for chat text on demand.

const overs = balls => `${Math.floor(balls / 6)}.${balls % 6}`;
const strikeRate = (runs, balls) => (balls ? (runs * 100 / balls).toFixed(0) : "0");
const economy = (runs, balls) => (balls ? (runs * 6 / balls).toFixed(1) : "-");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function clip(text, max) {
    const chars = [...String(text)];
    return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
}
/** Safe in normal message text. */
const safe = (text, max = 24) => require("discord.js").escapeMarkdown(clip(text, max)).replace(/@/g, "@\u200b").replace(/</g, "‹");
/** Safe inside a code block. */
const plain = (text, max) => clip(String(text).replace(/`/g, "'").replace(/\s+/g, " "), max);
const cell = (text, width) => {
    const value = plain(text, width);
    return value + " ".repeat(Math.max(0, width - [...value].length));
};
const num = (value, width) => String(value).padStart(width);
/** Join parts, stopping before Discord's length limit. */
function joinWithin(parts, separator, max) {
    let out = "";
    for (let i = 0; i < parts.length; i++) {
        const next = out ? out + separator + parts[i] : parts[i];
        if (next.length > max - 12) return `${out}${separator}+${parts.length - i} more`;
        out = next;
    }
    return out;
}
const relative = ms => `<t:${Math.floor(ms / 1000)}:R>`;

function careerFigures(c) {
    return [
        { title:"Batting", metric:"Runs", value:c.runs, rows:[
            ["Innings",c.innings], ["Average",c.outs ? (c.runs/c.outs).toFixed(1) : "–"],
            ["Strike rate",c.balls ? strikeRate(c.runs,c.balls) : "–"],
            ["Highest score",c.best ? c.best.runs+(c.best.out?"":"*") : "–"],
            ["50s / 100s",c.fifties+" / "+c.hundreds]
        ]},
        { title:"Bowling", metric:"Wickets", value:c.wickets, rows:[
            ["Overs",overs(c.ballsBowled)], ["Average",c.wickets ? (c.runsConceded/c.wickets).toFixed(2) : "–"],
            ["Economy",c.ballsBowled ? (6*c.runsConceded/c.ballsBowled).toFixed(2) : "–"],
            ["Best figures",c.bestBowling ? c.bestBowling.wickets+"-"+c.bestBowling.runs : "–"],
            ["3–4W / 5W+",(c.threes??0)+" / "+c.fives]
        ]}
    ];
}

module.exports = { careerFigures, overs, strikeRate, economy, plural, clip, safe, plain, cell, num, joinWithin, relative };
