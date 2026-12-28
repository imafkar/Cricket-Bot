// Ball-by-ball lines. Add your own: {bat} and {bowl} become player names.
const LINES = {
    0: ["Solid defence from {bat}.", "{bat} leaves it alone. Dot ball.", "Tight from {bowl}. No run.", "Straight to the fielder. Nothing doing."],
    1: ["{bat} nudges it away for a single.", "Quick feet, quick single.", "Worked into the gap for one."],
    2: ["Good running! {bat} comes back for two.", "Pushed into the deep for a couple.", "{bat} places it nicely and gets two."],
    3: ["Chased down just inside the rope. Three runs.", "Great running from {bat}: three taken.", "Into the big gap. They run three."],
    4: ["**FOUR!** {bat} threads the gap.", "**FOUR!** Cracked through the covers.", "**FOUR!** {bowl} strays and {bat} cashes in.", "**FOUR!** One bounce and over the rope."],
    5: ["Overthrows! {bat} ends up with **five**.", "Chaos in the field, and that's **five**.", "A wild throw turns it into **five**."],
    6: ["**SIX!** {bat} sends it into the stands.", "**SIX!** That's huge from {bat}.", "**SIX!** {bowl} can only watch it sail away.", "**SIX!** Clean as you like."]
};
const DROPS = ["Put down! {bat} gets a second life.", "It bursts through the hands. {bat} survives!", "Dropped! {bowl} can't believe it."];
const BOWLED = ["Timber! {bowl} cleans up {bat}.", "Through the gate! {bat} has to go.", "{bowl} hits top of off."];
const CAUGHT = ["Up in the air… and taken!", "Edged and gone!", "Safe hands. {bat} is on the way back."];

const any = list => list[Math.floor(Math.random() * list.length)];
const fillIn = (line, bat, bowl) => line.replace(/\{bat\}/g, bat).replace(/\{bowl\}/g, bowl);

module.exports = {
    runs: (n, bat, bowl) => fillIn(any(LINES[n]), bat, bowl),
    drop: (bat, bowl) => fillIn(any(DROPS), bat, bowl),
    wicket: (how, bat, bowl) => fillIn(any(how === "Caught" ? CAUGHT : BOWLED), bat, bowl)
};
