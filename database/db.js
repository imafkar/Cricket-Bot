// Match history, player stats and live-match recovery, in one SQLite file.
// Keep the live checkpoint until the result and all player rows commit together.
const path = require("node:path");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL, channel_id TEXT NOT NULL, played_at INTEGER NOT NULL,
    overs INTEGER NOT NULL, team_a TEXT NOT NULL, team_b TEXT NOT NULL,
    winner TEXT NOT NULL, result TEXT NOT NULL, ranked INTEGER NOT NULL,
    potm_id TEXT, summary TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS player_matches (
    match_id INTEGER NOT NULL REFERENCES matches(id), guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL, name TEXT NOT NULL, outcome TEXT NOT NULL,
    ranked INTEGER NOT NULL, potm INTEGER NOT NULL,
    batted INTEGER NOT NULL, out INTEGER NOT NULL,
    runs INTEGER NOT NULL, balls INTEGER NOT NULL, fours INTEGER NOT NULL, sixes INTEGER NOT NULL,
    wickets INTEGER NOT NULL, balls_bowled INTEGER NOT NULL, runs_conceded INTEGER NOT NULL,
    maidens INTEGER NOT NULL, catches INTEGER NOT NULL, drops INTEGER NOT NULL,
    PRIMARY KEY (match_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_player ON player_matches (guild_id, user_id);
CREATE TABLE IF NOT EXISTS cups (channel_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS last_games (channel_id TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS live_lobbies (channel_id TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL);
`;

const LEADERBOARDS = {
    runs: { label: "Most runs", value: "SUM(runs)", format: v => `${v} runs` },
    wickets: { label: "Most wickets", value: "SUM(wickets)", format: v => `${v} wkts` },
    wins: { label: "Most wins", value: "SUM(outcome = 'W')", format: v => `${v} wins` },
    catches: { label: "Most catches", value: "SUM(catches)", format: v => `${v} catches` },
    potm: { label: "Player of the match awards", value: "SUM(potm)", format: v => `${v} awards` },
    average: { label: "Best batting average", value: "SUM(runs) * 1.0 / SUM(out)", having: "SUM(out) >= 3", format: v => v.toFixed(1), note: "Needs 3 dismissals" },
    strike: { label: "Best strike rate", value: "SUM(runs) * 100.0 / SUM(balls)", having: "SUM(balls) >= 30", format: v => v.toFixed(1), note: "Needs 30 balls faced" },
    economy: { label: "Best economy", value: "SUM(runs_conceded) * 6.0 / SUM(balls_bowled)", having: "SUM(balls_bowled) >= 30", asc: true, format: v => v.toFixed(2), note: "Needs 5 overs bowled" }
};

let db = null;
let checkpoint;

function backup() {
    if (!db || db.memory) throw new Error("A file-backed database is required");
    const dest = db.name + ".backup-" + Date.now() + ".db";
    db.prepare("VACUUM INTO ?").run(dest);
    return dest;
}

function migrate() {
    const version = db.pragma("user_version", { simple: true });
    if (version > 3) throw new Error("Newer database version " + version);
    const existing = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='matches'").get();
    if (existing && version < 3 && !db.memory) backup();
    db.transaction(() => {
        db.exec(SCHEMA);
        if (version < 3) {
            // In v2 a tie-break sometimes changed only the result text and winner column.
            for (const row of db.prepare("SELECT id, winner, result, summary FROM matches WHERE winner IN ('A','B') AND result LIKE '%(Super Over)'").all()) {
                if (JSON.parse(row.summary).winner === "T") setResult(row.id, row.winner, row.result);
            }
            db.pragma("user_version = 3");
        }
    })();
}

function open(file = path.join(__dirname, "cricketbot.db")) {
    try {
        const Database = require("better-sqlite3");
        db = new Database(file);
        db.exec("PRAGMA journal_mode = WAL;");
        migrate();
        db.exec(`CREATE TABLE IF NOT EXISTS afk_events (
          guild TEXT, player TEXT, game TEXT, at INTEGER,
          PRIMARY KEY(guild,player,game))`);
        checkpoint = db.prepare(`INSERT INTO live_lobbies (channel_id,data,saved_at) VALUES (?,?,?)
            ON CONFLICT(channel_id) DO UPDATE SET data=excluded.data, saved_at=excluded.saved_at
            WHERE live_lobbies.data <> excluded.data`);
    } catch (error) {
        db?.close(); db = null;
        console.warn("Database could not open:", error.message);
    }
    return Boolean(db);
}

const available = () => Boolean(db);

function recordMatch({ lobby, summary, winner, result, ranked, potmId, rows }) {
    if (!db) return null;
    return db.transaction(() => {
        const { lastInsertRowid } = db.prepare(`
            INSERT INTO matches (guild_id, channel_id, played_at, overs, team_a, team_b, winner, result, ranked, potm_id, summary)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(lobby.guildId, lobby.channelId, Date.now(), lobby.overs, lobby.teamAName, lobby.teamBName,
                winner, result, ranked ? 1 : 0, potmId, JSON.stringify(summary));
        const insert = db.prepare(`
            INSERT INTO player_matches VALUES (@matchId, @guildId, @userId, @name, @outcome, @ranked, @potm, @batted, @out,
                @runs, @balls, @fours, @sixes, @wickets, @ballsBowled, @runsConceded, @maidens, @catches, @drops)`);
        for (const row of rows) insert.run({ matchId: lastInsertRowid, guildId: lobby.guildId, ...row });
        return Number(lastInsertRowid);
    })();
}

function setResult(matchId, winner, result, decider = null) {
    db.transaction(() => {
        const row = db.prepare("SELECT summary FROM matches WHERE id = ?").get(matchId);
        if (!row) throw new Error("Missing tied match " + matchId);
        const summary = JSON.parse(row.summary);
        if (decider) (summary.deciders ||= []).push(decider);
        Object.assign(summary, { winner, result });
        db.prepare("UPDATE matches SET winner=?, result=?, summary=? WHERE id=?")
            .run(winner, result, JSON.stringify(summary), matchId);
        const update = db.prepare("UPDATE player_matches SET outcome=? WHERE match_id=? AND user_id=?");
        for (const [id, player] of Object.entries(summary.players || {})) {
            if (!player.isBot) update.run(winner === "T" ? "T" : player.side === winner ? "W" : "L", matchId, id);
        }
    })();
}

function commitGame(lobby, write) {
    return db.transaction(() => {
        const id = write();
        lobby.matchId = id || lobby.matchId || null;
        deleteLobby(lobby.channelId);
        db.prepare("INSERT OR REPLACE INTO last_games VALUES (?,?,?)")
            .run(lobby.channelId, JSON.stringify(lobby), lobby.finishedAt);
        return id;
    })();
}

function loadFinished(ttl) {
    db.prepare("DELETE FROM last_games WHERE saved_at < ?").run(Date.now() - ttl);
    return readRows("last_games");
}

function cup(channelId, data) {
    if (data === null) return db.prepare("DELETE FROM cups WHERE channel_id=?").run(channelId);
    if (data) db.prepare("INSERT OR REPLACE INTO cups VALUES (?,?)").run(channelId, JSON.stringify(data));
    const row = db.prepare("SELECT data FROM cups WHERE channel_id=?").get(channelId);
    return row ? JSON.parse(row.data) : null;
}

function career(guildId, userId, scope = "all") {
    if (!db) return null;
    const filter = scope === "ranked" ? " AND ranked=1" : scope === "practice" ? " AND ranked=0" : "";
    const total = db.prepare(`
        SELECT COUNT(*) matches, SUM(outcome = 'W') wins, SUM(outcome = 'L') losses, SUM(outcome = 'T') ties,
            SUM(ranked) ranked, SUM(potm) potm, SUM(batted) innings, SUM(out) outs, SUM(runs) runs, SUM(balls) balls,
            SUM(fours) fours, SUM(sixes) sixes, SUM(runs >= 50 AND runs < 100) fifties, SUM(runs >= 100) hundreds,
            SUM(wickets) wickets, SUM(balls_bowled) ballsBowled, SUM(runs_conceded) runsConceded,
            SUM(maidens) maidens, SUM(wickets >= 5) fives, SUM(catches) catches, SUM(drops) drops
        FROM player_matches WHERE guild_id = ? AND user_id = ?${filter}`).get(guildId, userId);
    if (!total.matches) return null;
    total.best = db.prepare(`SELECT runs, out FROM player_matches WHERE guild_id = ? AND user_id = ?${filter} AND batted = 1 ORDER BY runs DESC, out ASC LIMIT 1`).get(guildId, userId);
    total.bestBowling = db.prepare(`SELECT wickets, runs_conceded runs FROM player_matches WHERE guild_id = ? AND user_id = ?${filter} AND balls_bowled > 0 ORDER BY wickets DESC, runs_conceded ASC LIMIT 1`).get(guildId, userId);
    total.form = db.prepare(`SELECT outcome, runs, wickets FROM player_matches WHERE guild_id = ? AND user_id = ?${filter} ORDER BY match_id DESC LIMIT 5`).all(guildId, userId);
    total.streak = db.prepare(`SELECT count(*) n FROM player_matches WHERE guild_id=@g AND user_id=@u ${filter}
        AND match_id > COALESCE((SELECT max(match_id) FROM player_matches WHERE guild_id=@g AND user_id=@u ${filter} AND outcome!='W'),0)`).get({g:guildId,u:userId}).n;
    total.badges = [total.runs >= 100 && "Centurion", total.wickets >= 10 && "Strike bowler",
        total.catches >= 5 && "Safe hands", total.streak >= 3 && "On fire", total.potm >= 1 && "Match star"].filter(Boolean);
    return total;
}

function leaderboard(guildId, metric) {
    const def = LEADERBOARDS[metric];
    if (!db || !Object.hasOwn(LEADERBOARDS, metric)) return [];
    return db.prepare(`
        SELECT user_id userId, name, COUNT(*) matches, ${def.value} score, MAX(match_id)
        FROM player_matches WHERE guild_id = ? AND ranked = 1
        GROUP BY user_id HAVING ${def.having || `${def.value} > 0`}
        ORDER BY score ${def.asc ? "ASC" : "DESC"}, matches ASC LIMIT 10`).all(guildId);
}

function history(guildId, limit = 10) {
    if (!db) return [];
    return db.prepare("SELECT id, played_at playedAt, overs, team_a teamA, team_b teamB, winner, result, ranked FROM matches WHERE guild_id = ? ORDER BY id DESC LIMIT ?").all(guildId, limit);
}

function getMatch(guildId, id) {
    const row = db?.prepare("SELECT summary, result FROM matches WHERE id = ? AND guild_id = ?").get(id, guildId);
    return row ? { ...JSON.parse(row.summary), result: row.result, id } : null;
}

// Ratings use only the human, ranked rows. Replay chronologically so a late
// tie-break automatically revises the subsequent ratings in that season.
function ratings(guild, year) {
    const rows = db.prepare(`SELECT p.match_id id, p.user_id uid, p.name, p.outcome
        FROM player_matches p JOIN matches m ON m.id=p.match_id
        WHERE p.guild_id=? AND p.ranked=1 AND m.played_at>=? AND m.played_at<? ORDER BY p.match_id`)
        .all(guild, Date.UTC(year,0,1), Date.UTC(year+1,0,1));
    const table = new Map();
    for (const game of Map.groupBy(rows, r => r.id).values()) {
        for (const p of game) {
            if (!table.has(p.uid)) table.set(p.uid, { uid:p.uid, rating:1000, games:0 });
            const entry = table.get(p.uid);
            entry.name = p.name;
            entry.games++;
        }
        const mean = side => {
            const team = game.filter(p => p.outcome === side);
            return team.reduce((sum,p) => sum + table.get(p.uid).rating, 0) / team.length;
        };
        if (game.some(p => p.outcome === "W") && game.some(p => p.outcome === "L")) {
            const change = Math.round(24 / (1 + 10 ** ((mean("W") - mean("L")) / 400)));
            for (const p of game) table.get(p.uid).rating += p.outcome === "W" ? change : -change;
        }
    }
    return [...table.values()].sort((a,b) => b.rating - a.rating || b.games - a.games);
}

function headToHead(guild, a, b) {
    const results = db.prepare(`SELECT a.outcome, json_extract(m.summary, '$.players."' || a.user_id || '".side') as sa,
        json_extract(m.summary, '$.players."' || b.user_id || '".side') as sb
        FROM player_matches a JOIN player_matches b USING(match_id) JOIN matches m ON a.match_id=m.id
        WHERE a.guild_id=? AND a.user_id=? AND b.user_id=? AND a.ranked=1 AND b.ranked=1`).all(guild,a,b);
    const totals = { W:0, L:0, T:0 };
    for (const r of results) if (r.sa && r.sb && r.sa !== r.sb) totals[r.outcome]++;
    return totals;
}

function saveLobby(channelId, data) {
    checkpoint.run(channelId, JSON.stringify(data), Date.now());
}
function deleteLobby(channelId) { db?.prepare("DELETE FROM live_lobbies WHERE channel_id = ?").run(channelId); }
function readRows(table) {
    return db.prepare("SELECT channel_id, data FROM " + table).all().flatMap(row => {
        try { return [JSON.parse(row.data)]; }
        catch { console.error("Unreadable saved game in channel", row.channel_id); return []; }
    });
}
function loadLobbies() { return db ? readRows("live_lobbies") : []; }
function close() { db?.close(); db = null; checkpoint = null; }

function logAbsence(guild,player,game,now=Date.now()){
    if(!db)return;
    db.prepare("DELETE FROM afk_events WHERE at<=?").run(now-86400000);
    db.prepare("INSERT OR IGNORE INTO afk_events VALUES(?,?,?,?)").run(guild,player,game,now);
}
function cooldown(guild,player,now=Date.now()){
    if(!db)return 0;
    const {n,last}=db.prepare("SELECT COUNT(*) n,MAX(at) last FROM afk_events WHERE guild=? AND player=? AND at>?").get(guild,player,now-86400000);
    const until=last+[0,0,10,30,120,360][Math.min(5,n)]*60000;
    return until>now?until:0;
}
module.exports = {
    logAbsence,cooldown,
    LEADERBOARDS, open, close, backup, ratings, headToHead, commitGame, loadFinished, cup, available, recordMatch, setResult, career, leaderboard, history, getMatch,
    saveLobby, deleteLobby, loadLobbies
};
