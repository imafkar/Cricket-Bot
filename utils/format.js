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

module.exports = { overs, strikeRate, economy, plural, clip, safe, plain, cell, num, joinWithin, relative };
