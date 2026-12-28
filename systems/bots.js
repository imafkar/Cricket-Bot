// How bots (and players on autopilot) choose their numbers.
// Hard bots study the numbers an opponent has ALREADY played this match.
// They never look at the number being chosen for the current ball.

const randomInt = ({ min, max }) => Math.floor(Math.random() * (max - min + 1)) + min;

function weighted(options) {
    let roll = Math.random() * options.reduce((sum, o) => sum + o.weight, 0);
    for (const o of options) {
        roll -= o.weight;
        if (roll <= 0) return o.n;
    }
    return options[options.length - 1].n;
}

/** Chance of each number 0-6, from the opponent's last 18 picks. Recent picks count more. */
function habits(history = []) {
    const weight = Array(7).fill(1);
    history.slice(-18).forEach((n, i, all) => { weight[n] += 0.5 + (i + 1) / all.length; });
    const sum = weight.reduce((a, b) => a + b, 0);
    return weight.map(w => w / sum);
}

function choose(slot, range, { difficulty = "normal", opponentPicks = [], need = null,
    left = 120, wickets = 10, batterMax = 6 } = {}) {
    const batting = slot === "bat";
    if (slot === "cBat" || slot === "cField") return randomInt(range);
    if (difficulty === "easy") {
        return Math.random() < 0.65 ? randomInt({ min: 0, max: batting ? 3 : 2 }) : randomInt(range);
    }
    if (difficulty === "expert") {
        const prob = habits(opponentPicks);
        const required = need == null ? 0 : need / left;
        const max = batting ? range.max : batterMax;
        if (left === 1 && need === max && !batting) return max;
        const options = [];
        for (let n = batting && need && left === 1 ? Math.min(max, need) : 0; n <= max; n++) {
            const urgent = need != null && n >= need;
            const risk = (wickets === 1 ? 16 : 9) * (left <= 3 || required > 4 ? 0.3 : 1);
            const utility = batting ? (urgent ? 10 : n) * (1 - prob[n]) - risk * prob[n]
                : prob[n] * (3 + n + (urgent ? 8 : 0) + (n >= required && required > 3 ? 4 : 0));
            options.push({ n, weight: batting ? Math.exp(utility * 1.3) : 0.02 + utility ** 2 });
        }
        return weighted(options);
    }
    if (difficulty !== "hard") return randomInt(range);
    const chance = habits(opponentPicks);
    const options = [];
    for (let n = range.min; n <= range.max; n++) {
        // Bowling: aim at the batter's favourites, and at big shots.
        // Batting: runs gained, less the risk that the bowler plays the same number.
        const value = slot === "bowl"
            ? chance[n] * (4 + n)
            : Math.max(0.05, n * (1 - chance[n]) - 9 * chance[n]);
        options.push({ n, weight: value ** 2 });
    }
    return weighted(options);
}

module.exports = { choose };
