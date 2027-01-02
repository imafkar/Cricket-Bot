// Match history, player stats and live-match recovery, in one SQLite file.
// Keep the live checkpoint until the result and all player rows commit together.
const path = require("node:path");

const insights = require("./insights");
/** One row per match, one per human per match, plus saved games, cups and rematch data. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS leaderboard_usernames (
    user_id TEXT PRIMARY KEY, username TEXT
);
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
CREATE TABLE IF NOT EXISTS player_details (
    match_id INTEGER NOT NULL, user_id TEXT NOT NULL,
    fast50 INTEGER, fast100 INTEGER, keeper_catches INTEGER, hat_tricks INTEGER,
    t20 INTEGER, pressure_balls INTEGER, pressure_runs INTEGER, pressure_bowled INTEGER,
    pressure_cost INTEGER, pressure_wickets INTEGER, set_wickets INTEGER,
    PRIMARY KEY(match_id,user_id),
    FOREIGN KEY(match_id,user_id) REFERENCES player_matches(match_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_matches_guild_id ON matches(guild_id,id);
CREATE INDEX IF NOT EXISTS idx_player ON player_matches (guild_id, user_id);
CREATE TABLE IF NOT EXISTS cups (channel_id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS last_games (channel_id TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS live_lobbies (channel_id TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL);
`;

/**
 * Each entry is an SQL aggregate. `having` sets the minimum to qualify; `asc` means lower is better.
 * These strings go straight into SQL, so never build them from user input.
 */
const LEADERBOARDS = {
    boundaries:{label:"Most boundaries",value:"SUM(fours+sixes)",format:String},
    catchrate:{label:"Catch conversion",value:"100.0*SUM(catches)/SUM(catches+drops)",having:"SUM(catches+drops)>=5",format:v=>v.toFixed(1)+"%",note:"Minimum 5 chances"},
    pressure:{label:"Pressure runs",value:"SUM(pressure_runs)",format:String,note:"11v11 T20 pressure balls"},
    pressurewkts:{label:"Pressure wickets",value:"SUM(pressure_wickets)",format:String,note:"11v11 T20 pressure balls"},
    setwickets:{label:"Set batters dismissed",value:"SUM(set_wickets)",format:String,note:"Batters on 30 or more"},
    impact: {label:"Mid Wicket MVP",value:"SUM(runs+20*wickets+10*catches)",format:v=>v+" pts",note:"1 per run · 20 per wicket · 10 per catch"},
    high: {label:"Highest score",value:"MAX(runs)",format:v=>v+" runs"},
    fifties: {label:"Most fifties",value:"SUM(runs BETWEEN 50 AND 99)",format:String},
    hundreds: {label:"Most hundreds",value:"SUM(runs>=100)",format:String},
    fours: {label:"Most fours",value:"SUM(fours)",format:String},
    sixes: {label:"Most sixes",value:"SUM(sixes)",format:String},
    fast50: {label:"Fastest fifty",value:"MIN(fast50)",asc:true,format:v=>v+" balls"},
    fast100: {label:"Fastest hundred",value:"MIN(fast100)",asc:true,format:v=>v+" balls"},
    bowlavg: {label:"Best bowling average",value:"1.0*SUM(runs_conceded)/SUM(wickets)",asc:true,having:"SUM(wickets)>=3",note:"Minimum 3 wickets",format:v=>v.toFixed(2)},
    bowlsr: {label:"Best bowling strike rate",value:"1.0*SUM(balls_bowled)/SUM(wickets)",asc:true,having:"SUM(wickets)>=3",note:"Minimum 3 wickets",format:v=>v.toFixed(2)},
    figures: {label:"Best bowling figures",value:"MAX(wickets*100000-runs_conceded)",format:v=>Math.ceil(v/100000)+"–"+(Math.ceil(v/100000)*100000-v)},
    threes: {label:"Most 3–4 wicket hauls",value:"SUM(wickets BETWEEN 3 AND 4)",format:String},
    fives: {label:"Most 5+ wicket hauls",value:"SUM(wickets>=5)",format:String},
    hats: {label:"Most hat-tricks",value:"SUM(hat_tricks)",format:String},
    keeper: {label:"Most keeper catches",value:"SUM(keeper_catches)",format:String},
    runs: { label: "Most runs", value: "SUM(runs)", format: v => `${v} runs` },
    wickets: { label: "Most wickets", value: "SUM(wickets)", format: v => `${v} wkts` },
    wins: { label: "Most wins", value: "SUM(outcome = 'W')", format: v => `${v} wins` },
    catches: { label: "Most catches", value: "SUM(catches)", format: v => `${v} catches` },
    potm: { label: "Player of the match awards", value: "SUM(potm)", format: v => `${v} awards` },
    average: { label: "Best batting average", value: "SUM(runs) * 1.0 / SUM(out)", having: "SUM(out) >= 3", format: v => v.toFixed(1), note: "Needs 3 dismissals" },
    strike: { label: "Best strike rate", value: "SUM(runs) * 100.0 / SUM(balls)", having: "SUM(balls) >= 30", format: v => v.toFixed(1), note: "Needs 30 balls faced" },
    economy: { label: "Best economy", value: "SUM(runs_conceded) * 6.0 / SUM(balls_bowled)", having: "SUM(balls_bowled) >= 30", asc: true, format: v => v.toFixed(2), note: "Needs 5 overs bowled" }
};

/** Null when the database couldn't open. Callers check available(). */
let db = null;
let checkpoint;

/** Consistent snapshot of the live database (VACUUM INTO). */
function backup() {
    if (!db || db.memory) throw new Error("A file-backed database is required");
    const dest = db.name + ".backup-" + Date.now() + ".db";
    db.prepare("VACUUM INTO ?").run(dest);
    return dest;
}

/** Creates or upgrades tables. An older file database is backed up first. */
function migrate() {
    const version = db.pragma("user_version", { simple: true });
    if (version > 3) throw new Error("Newer database version " + version);
    const existing = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='matches'").get();
    if (existing && version < 3 && !db.memory) backup();
    db.transaction(() => {
        db.exec(SCHEMA);
        insights.migrate(db);
        if (version < 3) {
            // In v2 a tie-break sometimes changed only the result text and winner column.
            for (const row of db.prepare("SELECT id, winner, result, summary FROM matches WHERE winner IN ('A','B') AND result LIKE '%(Super Over)'").all()) {
                if (JSON.parse(row.summary).winner === "T") setResult(row.id, row.winner, row.result);
            }
            db.pragma("user_version = 3");
        }
    })();
}

/** Opens the database and prepares the checkpoint statement. Returns false on failure. */
function open(file = path.join(__dirname, "cricketbot.db")) {
    try {
        ratingCache.clear();
        prefixes.clear();
        const Database = require("better-sqlite3");
        db = new Database(file);
        db.exec("PRAGMA journal_mode = WAL;");
        migrate();
        db.exec(`CREATE TABLE IF NOT EXISTS server_prefixes (guild TEXT PRIMARY KEY, prefix TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS display_themes (guild TEXT NOT NULL, owner TEXT NOT NULL, theme INTEGER NOT NULL CHECK(theme BETWEEN 1 AND 5), PRIMARY KEY(guild,owner));
        CREATE TABLE IF NOT EXISTS role_preferences (guild TEXT, player TEXT, first TEXT NOT NULL, second TEXT, PRIMARY KEY(guild,player));
        CREATE TABLE IF NOT EXISTS afk_events (
          guild TEXT, player TEXT, game TEXT, at INTEGER,
          PRIMARY KEY(guild,player,game))`);
        for(const row of db.prepare("SELECT guild,prefix FROM server_prefixes").all())prefixes.set(row.guild,row.prefix);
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

// Discord usernames are account-wide. A null row marks an unavailable account.
function missingUsernames() {
    return db.prepare(`SELECT user_id FROM player_matches WHERE ranked=1
        EXCEPT SELECT user_id FROM leaderboard_usernames`).pluck().all();
}

function backfillUsername(id, username) {
    // A match may have supplied a newer username during the Discord lookup.
    return db.prepare("INSERT OR IGNORE INTO leaderboard_usernames VALUES (?,?)")
        .run(id,username).changes;
}

function leaderboardNames(rows) {
    if (!rows.length || !db) return rows;
    const lookup=db.prepare("SELECT username FROM leaderboard_usernames WHERE user_id=?").pluck();
    return rows.map(row=>({...row,name:lookup.get(row.userId) || row.name}));
}

/** Saves a finished match, its player rows and detail stats in one transaction. */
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
        const detail=db.prepare(`INSERT INTO player_details
            (match_id,user_id,fast50,fast100,keeper_catches,hat_tricks,t20,pressure_balls,pressure_runs,
             pressure_bowled,pressure_cost,pressure_wickets,set_wickets) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
        const saveInsights=insights.insights(db);
        const saveName=db.prepare(`INSERT INTO leaderboard_usernames VALUES (?,?)
            ON CONFLICT(user_id) DO UPDATE SET username=excluded.username
            WHERE leaderboard_usernames.username IS NOT excluded.username`);
        for (const row of rows) {
            insert.run({matchId:lastInsertRowid,guildId:lobby.guildId,...row});
            if (row.username) saveName.run(row.userId,row.username);
            saveInsights(lastInsertRowid,row.userId,summary,lobby.match?.histories);
            const stats=(summary.innings||[]).map(i=>i.stats?.[row.userId]).filter(Boolean);
            if(!stats.length)continue;
            const sum=k=>stats.reduce((n,s)=>n+(s[k]||0),0);
            const t20=Number(summary.overs===20 && summary.innings.some(i=>i.order?.length===11));
            detail.run(lastInsertRowid,row.userId,sum("fast50")||null,sum("fast100")||null,
                summary.players?.[row.userId]?.role==="wk"?row.catches:0,sum("hatTricks"),t20,
                sum("pressureBalls"),sum("pressureRuns"),sum("pressureBowled"),sum("pressureCost"),
                sum("pressureWickets"),sum("setWickets"));
        }
        return Number(lastInsertRowid);
    })();
}

/** Changes the winner after a Super Over, including each player's win or loss. */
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

/** Records the result, removes the live checkpoint and keeps a rematch copy, all or nothing. */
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

/** Recently finished games, for rematch and Super Over after a restart. */
function loadFinished(ttl) {
    db.prepare("DELETE FROM last_games WHERE saved_at < ?").run(Date.now() - ttl);
    return readRows("last_games");
}

/** Pass data to save, null to delete, or nothing to read. */
function cup(channelId, data) {
    if (data === null) return db.prepare("DELETE FROM cups WHERE channel_id=?").run(channelId);
    if (data) db.prepare("INSERT OR REPLACE INTO cups VALUES (?,?)").run(channelId, JSON.stringify(data));
    const row = db.prepare("SELECT data FROM cups WHERE channel_id=?").get(channelId);
    return row ? JSON.parse(row.data) : null;
}

/** Totals, bests, recent form and badges for one player. Scope is all, ranked or practice. */
function career(guildId, userId, scope = "all") {
    if (!db) return null;
    const filter = scope === "ranked" ? " AND ranked=1" : scope === "practice" ? " AND ranked=0" : "";
    const total = db.prepare(`
        SELECT COUNT(*) matches, SUM(outcome = 'W') wins, SUM(outcome = 'L') losses, SUM(outcome = 'T') ties,
            SUM(ranked) ranked, SUM(potm) potm, SUM(batted) innings, SUM(out) outs, SUM(runs) runs, SUM(balls) balls,
            SUM(fours) fours, SUM(sixes) sixes, SUM(runs >= 50 AND runs < 100) fifties, SUM(runs >= 100) hundreds,
            SUM(wickets) wickets, SUM(balls_bowled) ballsBowled, SUM(runs_conceded) runsConceded,
            SUM(maidens) maidens, SUM(wickets >= 5) fives, SUM(catches) catches, SUM(drops) drops,
            SUM(wickets BETWEEN 3 AND 4) threes, SUM(balls_bowled>0) spells,
            SUM(out=1 AND runs=0 AND balls>0) ducks, SUM(out=1 AND runs=0 AND balls=1) golden,
            COUNT(d.match_id) tracked, MIN(fast50) fast50, MIN(fast100) fast100,
            SUM(keeper_catches) keeper, SUM(hat_tricks) hats, SUM(t20) t20,
            SUM(pressure_balls) pb,SUM(pressure_runs) pr,SUM(pressure_bowled) pd,
            SUM(pressure_cost) pc,SUM(pressure_wickets) pw,SUM(set_wickets) setWickets
        FROM player_matches LEFT JOIN player_details d USING(match_id,user_id) WHERE guild_id = ? AND user_id = ?${filter}`).get(guildId, userId);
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

/** Where this player places on each career total. */
function profileRanks(guildId,userId){
    const entry=careerEntry(guildId,userId);
    const totals=db.prepare(`SELECT * FROM (
        SELECT user_id, SUM(runs) runs, SUM(wickets) wickets, SUM(catches) catches, SUM(potm) potm,
        RANK() OVER (ORDER BY SUM(runs) DESC) battingRank,
        RANK() OVER (ORDER BY SUM(wickets) DESC) bowlingRank,
        RANK() OVER (ORDER BY SUM(catches) DESC) fieldingRank,
        RANK() OVER (ORDER BY SUM(potm) DESC) awardRank
        FROM player_matches WHERE guild_id=? AND ranked=1 GROUP BY user_id
    ) WHERE user_id=?`).get(guildId,userId);
    return {...totals,entry,rating:entry?.rating,overallRank:entry?.rank};
}

/** Top ten ranked players for one metric. */
function leaderboard(guildId, metric) {
    const def = LEADERBOARDS[metric];
    if (!db || !Object.hasOwn(LEADERBOARDS, metric)) return [];
    return db.prepare(`
        SELECT user_id userId, name, COUNT(*) matches, ${def.value} score, MAX(player_matches.match_id)
        FROM player_matches LEFT JOIN player_details USING(match_id,user_id) WHERE guild_id = ? AND ranked = 1
        GROUP BY user_id HAVING ${def.having || `${def.value} > 0`}
        ORDER BY score ${def.asc ? "ASC" : "DESC"}, matches ASC, user_id ASC LIMIT 10`).all(guildId);
}

function history(guildId, limit = 10) {
    if (!db) return [];
    return db.prepare("SELECT id, played_at playedAt, overs, team_a teamA, team_b teamB, winner, result, ranked FROM matches WHERE guild_id = ? ORDER BY id DESC LIMIT ?").all(guildId, limit);
}

function getMatch(guildId, id) {
    const row = db?.prepare("SELECT summary, result FROM matches WHERE id = ? AND guild_id = ?").get(id, guildId);
    return row ? { ...JSON.parse(row.summary), result: row.result, id } : null;
}

// Completed scorecards are immutable for rating purposes. A Super Over
// changes the winner but does not alter these performance inputs.
const ratingCache=new Map();
/** Performance ratings, cached until a newer match is saved. `year` null means all time. */
function ratings(guild,year=null){
    const key=guild+"/"+year;
    const latest=year==null?db.prepare("SELECT MAX(id) id FROM matches WHERE guild_id=?").get(guild).id
        :db.prepare("SELECT MAX(id) id FROM matches WHERE guild_id=? AND played_at>=? AND played_at<?")
        .get(guild,Date.UTC(year,0,1),Date.UTC(year+1,0,1)).id;
    const hit=ratingCache.get(key);
    if(hit && hit.latest===latest)return hit.rows;
    const rows=insights.season(db,guild,year);
    if(ratingCache.size>=32)ratingCache.delete(ratingCache.keys().next().value);
    ratingCache.set(key,{latest,rows});
    return rows;
}
function careerEntry(guild,id){
    return ratings(guild).find(p=>p.uid===id);
}
function seasonEntry(guild,id){
    return ratings(guild,new Date().getUTCFullYear()).find(p=>p.uid===id);
}
function profilePage(guild,id,scope,page){return insights.pageData(db,guild,id,scope,page);}

/** Counts only ranked matches where the two were on opposite sides. */
function headToHead(guild, a, b) {
    const results = db.prepare(`SELECT a.outcome, json_extract(m.summary, '$.players."' || a.user_id || '".side') as sa,
        json_extract(m.summary, '$.players."' || b.user_id || '".side') as sb
        FROM player_matches a JOIN player_matches b USING(match_id) JOIN matches m ON a.match_id=m.id
        WHERE a.guild_id=? AND a.user_id=? AND b.user_id=? AND a.ranked=1 AND b.ranked=1`).all(guild,a,b);
    const totals = { W:0, L:0, T:0 };
    for (const r of results) if (r.sa && r.sb && r.sa !== r.sb) totals[r.outcome]++;
    return totals;
}

/** Checkpoint of a live game, used to resume after a restart. */
function saveLobby(channelId, data) {
    checkpoint.run(channelId, JSON.stringify(data), Date.now());
}
function deleteLobby(channelId) { db?.prepare("DELETE FROM live_lobbies WHERE channel_id = ?").run(channelId); }
/** Skips a corrupt row rather than failing the whole startup. */
function readRows(table) {
    return db.prepare("SELECT channel_id, data FROM " + table).all().flatMap(row => {
        try { return [JSON.parse(row.data)]; }
        catch { console.error("Unreadable saved game in channel", row.channel_id); return []; }
    });
}
function loadLobbies() { return db ? readRows("live_lobbies") : []; }
const prefixes=new Map();
function close() { prefixes.clear(); ratingCache.clear(); db?.close(); db = null; checkpoint = null; }

/** Records an AFK incident and drops those older than 24 hours. */
function logAbsence(guild,player,game,now=Date.now()){
    if(!db)return;
    db.prepare("DELETE FROM afk_events WHERE at<=?").run(now-86400000);
    db.prepare("INSERT OR IGNORE INTO afk_events VALUES(?,?,?,?)").run(guild,player,game,now);
}
/** When this player may next play ranked, or 0. Grows with incidents in the last 24 hours. */
function cooldown(guild,player,now=Date.now()){
    if(!db)return 0;
    const {n,last}=db.prepare("SELECT COUNT(*) n,MAX(at) last FROM afk_events WHERE guild=? AND player=? AND at>?").get(guild,player,now-86400000);
    const until=last+[0,0,10,30,120,360][Math.min(5,n)]*60000;
    return until>now?until:0;
}
function rolePreference(guild,player) {
    return db?.prepare("SELECT first,second FROM role_preferences WHERE guild=? AND player=?").get(guild,player);
}
function savePreference(guild,player,first,second=null) {
    if(!db)throw Error("Storage unavailable");
    if(!first)return db.prepare("DELETE FROM role_preferences WHERE guild=? AND player=?").run(guild,player);
    db.prepare("INSERT OR REPLACE INTO role_preferences VALUES(?,?,?,?)").run(guild,player,first,second);
}

module.exports = {
    prefix(guild){return prefixes.get(guild);},
    savePrefix(guild,value){
        if(!db||!guild)throw Error("Storage unavailable");
        if(value===null){
            db.prepare("DELETE FROM server_prefixes WHERE guild=?").run(guild);
            prefixes.delete(guild);
        }else{
            db.prepare("INSERT OR REPLACE INTO server_prefixes (guild,prefix) VALUES (?,?)").run(guild,value);
            prefixes.set(guild,value);
        }
    },
    displayTheme(guild,owner="server") {
        if(guild && db)return db.prepare("SELECT theme FROM display_themes WHERE guild=? AND owner=?").get(guild,owner)?.theme;
    },
    saveTheme(guild,owner,theme) {
        if(!db || !guild)throw Error("Storage unavailable");
        if(theme===null)return db.prepare("DELETE FROM display_themes WHERE guild=? AND owner=?").run(guild,owner);
        db.prepare("INSERT OR REPLACE INTO display_themes VALUES(?,?,?)").run(guild,owner,theme);
    },
    missingUsernames, backfillUsername, leaderboardNames,
    rolePreference, savePreference,
    careerEntry,seasonEntry,profilePage,profileRanks,logAbsence,cooldown,
    LEADERBOARDS, open, close, backup, ratings, headToHead, commitGame, loadFinished, cup, available, recordMatch, setResult, career, leaderboard, history, getMatch,
    saveLobby, deleteLobby, loadLobbies
};

// Time synchronous public operations without retaining SQL or user data.
const metrics = require("../utils/metrics");
for (const key of ["saveLobby","commitGame","history","getMatch","ratings","career","profilePage","leaderboard"]) {
    const run = module.exports[key];
    module.exports[key] = function (...args) {
        const start = performance.now();
        try { return run.apply(this,args); }
        catch (err) { metrics.error("Database operation failed"); throw err; }
        finally { metrics.time("database",performance.now()-start); }
    };
}
