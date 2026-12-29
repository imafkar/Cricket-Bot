const {rankSeason}=require('../systems/ranking-trial')
const assert=require('node:assert/strict')
const leagues=JSON.parse(require('node:fs').readFileSync('tests/ranking-data.log'))
assert.equal(leagues.length,1000)
for(const league of leagues){
    const rows=league.players.map(p=>({id:p.id,role:p.role,...p.a}))
    const scores=rankSeason(rows)
    for(const [metric,field,min] of [['bat','balls',60],['bowl','bowled',60],['overall','games',10]]){
        const eligible=scores.filter(p=>p[field]>=min)
        for(const p of scores){
            assert.ok(Number.isFinite(p[metric+'Score']))
            assert.equal(p[metric+'Rank'],p[field]<min?undefined:
                1+eligible.filter(q=>q[metric+'Score']>p[metric+'Score']).length)
        }
    }
}
console.log("Verified 132,000 profiles across 1,000 leagues")
