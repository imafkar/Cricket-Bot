const test=require('node:test'),assert=require('node:assert/strict')
const {pressure}=require('../systems/pressure-trial')
const state={need:20,balls:6,wickets:5,score:146,batRuns:0,batBalls:0,conceded:0,bowled:0}
test('close chase counts for both sides but dead chases and easy finishes do not',()=>{
 assert.deepEqual(pressure(state),{close:true,rescue:false,finish:false,bat:true,bowl:true})
 for(const need of [1,37]){
   const x=pressure({...state,need})
   assert.ok(!x.bat&&!x.bowl)
 }
})
test('a slow batter or expensive bowler cannot receive credit for an otherwise easy or lost chase',()=>{
 const slow=pressure({...state,batBalls:6,batRuns:5})
 assert.ok(!slow.bat&&slow.bowl)
 const expensive=pressure({...state,bowled:6,conceded:32})
 assert.ok(expensive.bat&&!expensive.bowl)
})
test('first innings rescue and finish can overlap without double credit',()=>{
 const rescue=pressure({...state,need:Infinity,score:40,wickets:7,balls:100})
 assert.ok(rescue.bat&&!rescue.bowl)
 const both=pressure({...state,need:Infinity,score:100,wickets:4})
 assert.ok(both.rescue&&both.finish)
 assert.equal(both.bat,true)
})
