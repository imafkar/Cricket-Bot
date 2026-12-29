// Context available BEFORE a T20 ball. Keep this independent of the simulator.
function tight(need,balls,wickets){
    if(!Number.isFinite(need)||need<1||need>6*balls)return false
    const resources=Math.min(balls,10*wickets)
    return resources<=36 && need>=1.8*resources && need<=4.6*resources
}
function pressure({need,balls,wickets,score,batRuns,batBalls,conceded,bowled}){
    const close=tight(need,balls,wickets)
    // Remove this player's below-par scoring / excess concessions from the
    // chase before granting leverage. Previously missed opportunities still count.
    const batNeutral=need-Math.max(0,3.2*batBalls-batRuns)
    const bowlNeutral=need+Math.max(0,conceded-3.2*bowled)
    const rescue=wickets<=7 && score+Math.max(0,3.2*batBalls-batRuns)<22*(10-wickets) &&
        (need===Infinity || (need<=6*balls && need>1.8*Math.min(balls,10*wickets)))
    const finish=need===Infinity && balls<=12
    return {close,rescue,finish,
        bat:(close&&tight(batNeutral,balls,wickets))||rescue||finish,
        bowl:(close&&tight(bowlNeutral,balls,wickets))||finish}
}
module.exports={pressure,tight}
