// One over only. The last completed over stays until the next legal ball.
const colours = {
    "0": "#4A657B", "1": "#57E6B2", "2": "#BFABFF", "3": "#FF9A58",
    "4": "#47D9FF", "5": "#FF99D6", "6": "#FFCF35", W: "#DD203A"
};
const marks = Object.keys(colours);
const emojiName = mark => "mw_ball_" + (mark === "W" ? "wicket" : mark === "0" ? "dot" : mark);
const fallback = { 0:"⚫", 1:"🟢**1**", 2:"🟣**2**", 3:"🟠**3**", 4:"🔵**4**", 5:"⚪**5**", 6:"🟡**6**", W:"🔴**W**" };
let icons = null;
function useEmojis(collection) {
    const byName = new Map([...collection.values()].filter(e=>e.available !== false).map(e=>[e.name,e]));
    icons = marks.every(m=>byName.has(emojiName(m))) ? Object.fromEntries(marks.map(m=>{
        const e = byName.get(emojiName(m));
        return [m,"<"+(e.animated?"a":"")+":"+e.name+":"+e.id+">"];
    })) : null;
    return !!icons;
}
function current(inn) {
    const last = !inn.over.marks.length;
    const over = last ? inn.lastOver : inn.over;
    if (!over?.marks?.length) return null;
    const balls = over.marks.slice(-6).map(String);
    const title = last ? "Last over" : "This over";
    const total = over.runs + (over.runs === 1 ? " run" : " runs");
    return {balls, title, total, last};
}
function inline(row) {
    if (!row) return null;
    return row.title + "  " + row.balls.map(m => (icons || fallback)[m]).join(" ") +
        (row.last ? "  ·  **" + row.total + "**" : "");
}
function alt(row) {
    return row.title + " · " + row.balls.map(m=>m==="W"?"wicket":m==="0"?"dot":m).join(", ") + " · " + row.total;
}
module.exports = {colours, marks, emojiName, useEmojis, current, inline, alt, hasEmojis:()=>!!icons};
