// How bots (and players on autopilot) choose their numbers.
// Bots study the numbers an opponent has ALREADY played this match.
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

const levels = {
    normal: { memory: 8, strength: 0.55, explore: 0.24 },
    hard:   { memory: 16, strength: 0.95, explore: 0.12 },
    expert: { memory: 24, strength: 1.35, explore: 0.06 }
};

// Hard learns what follows the last pick. Expert also matches pairs.
function predict(history, max, level) {
    const recent = history.slice(-level.memory);
    const counts = Array(max + 1).fill(1);
    for (let i = 0; i < recent.length; i++) {
        const n = recent[i];
        if (n < 0 || n > max) continue;
        let weight = Math.pow(0.9, recent.length - i - 1);
        if (level !== levels.normal && i > 0 && recent[i-1] === recent.at(-1)) {
            weight *= level === levels.hard ? 2 : i > 1 && recent[i-2] === recent.at(-2) ? 7 : 3;
        }
        counts[n] += weight;
    }
    const total = counts.reduce((a,b) => a+b, 0);
    return counts.map(count => count / total);
}

function choose(slot, range, { hatTrick=false, difficulty = "normal", opponentPicks = [], ownPicks = [],
    need = null, left = 120, wickets = 10, batterMax = 6, catchChance = false } = {}) {
    if(slot==="cField" && opponentPicks.length && difficulty!=="easy"){
        const opts=Array.from({length:range.max},(_,i)=>i+1);
        const scores=opts.map(n=>opponentPicks.filter(v=>v===n).length);
        const best=opts.filter(n=>scores[n-1]===Math.max(...scores));
        return best[Math.floor(Math.random()*best.length)];
    }
    if (slot === "cBat" || slot === "cField") return randomInt(range);
    if(range.min===0 && (slot==="bowl" ? hatTrick && left>1 && Math.random()<0.2 :
        left>1 && (need==null||need<=3*(left-1)) && Math.random()<(catchChance?.025:.08)))return 0;
    const batting = slot === "bat";
    const max = batting ? range.max : Math.min(range.max, batterMax);
    if (difficulty === "easy") {
        const limit = Math.random() < 0.65 ? Math.min(max, batting ? 3 : 2) : max;
        return randomInt({ min:range.min, max:limit });
    }
    const level = levels[difficulty] || levels.normal;
    const chasing = need != null && need > 0;
    const required = chasing ? need / Math.max(1,left) : 0;
    // Future batters may be able to score six even when this striker cannot.
    const minimum = chasing ? Math.max(0,need - 6 * (left - 1)) : 0;
    if (minimum >= max) return max;
    const min = Math.max(range.min, minimum, 1);
    const chance = predict(opponentPicks, batting ? 6 : max, level);
    const pressure = Math.min(1,required / max);
    const wicketCost = Math.min(12, left * 2 / Math.max(1,wickets))
        * (catchChance ? 1/3 : 1) * (1 - pressure * 0.7);
    const options = [];
    for (let n = min; n <= max; n++) {
        const wins = chasing && n >= need;
        const repeated = ownPicks.at(-1) === n;
        const predictable = repeated ? (ownPicks.at(-2) === n ? 1.4 : 0.55) : 0;
        const probability = chance[n];
        let weight;
        if (batting) {
            // Excess runs have no value once the target is reached.
            const runs = chasing ? Math.min(need,n) : n;
            const value = (runs + (wins ? 2 : 0)) * (1 - probability)
                - wicketCost * probability - predictable;
            weight = Math.exp(level.strength * value);
        } else {
            // Blocking a winning shot takes priority over a speculative wicket.
            const threat = 1 + n + wicketCost + (wins ? 8 : 0) + (required >= 3 && n >= required ? 3 : 0);
            const evidence = probability * threat;
            weight = Math.pow(evidence, 1 + level.strength) * Math.exp(-predictable * (1 - probability));
        }
        options.push({n,weight});
    }
    // Mix in alternatives so an opponent cannot simply mirror our last play.
    return Math.random() < level.explore ? randomInt({min,max}) : weighted(options);
}

module.exports = { choose };
