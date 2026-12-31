// No user database. Build a disposable copy using the production migrations.
const assert=require("node:assert/strict");
const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
const db=require("../database/db");
const Database=require("better-sqlite3");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"mw-index-"));
const file=path.join(dir,"history.db");
assert.ok(db.open(file));
db.close();
const raw=new Database(file);
try {
    raw.exec(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<50000)
        INSERT INTO matches SELECT i, i%100, 'test', i,20,'A','B','A','won',1,NULL,'{}' FROM n`);
    const queries=[
        "SELECT id,played_at,overs,team_a,team_b,winner,result,ranked FROM matches WHERE guild_id=? ORDER BY id DESC LIMIT 10",
        "SELECT MAX(id) FROM matches WHERE guild_id=?",
        "SELECT MAX(id) FROM matches WHERE guild_id=? AND played_at>=1000 AND played_at<10000"
    ];
    function run(label) {
        return queries.map(q=>{
            const query=raw.prepare(q);
            const plan=raw.prepare("EXPLAIN QUERY PLAN "+q).all("1").map(r=>r.detail).join(" ");
            const values=query.all("1");
            const start=performance.now();
            for(let i=0;i<200;i++)query.all(String(i%100));
            console.log(label, ((performance.now()-start)/200).toFixed(4),"ms",plan);
            return values;
        });
    }
    const indexed=run("indexed");
    raw.exec("DROP INDEX idx_matches_guild_id");
    assert.deepEqual(run("original"),indexed);
} finally {
    raw.close();
    for(const suffix of ["","-wal","-shm"]) fs.rmSync(file+suffix,{force:true});
    fs.rmdirSync(dir);
}
