// node tests/compare-themes.js <pre-change project directory>
const path=require("node:path");
const assert=require("node:assert/strict");
const {fixtures}=require("./theme-benchmark");
const render=require("../utils/render");
async function compare(){
    if(!process.argv[2])throw Error("Supply the pre-change project directory");
    const before=require(path.resolve(process.argv[2],"utils/render"));
    let count=0;
    for(let theme=1;theme<=5;theme++){
        const old=fixtures(before,theme), current=fixtures(render,theme);
        for(const name of Object.keys(old)){
            const expected=await old[name]();
            for(const pass of ["first","repeat"]){
                const actual=await current[name]();
                assert.ok(expected?.length && Buffer.from(expected).equals(actual),theme+" "+name+" "+pass);
            }
            count++;
        }
    }
    // Both team colors and both widths share the fixed live band.
    for(const theme of [3,5]){
        for(const side of ["A","B"])for(const wide of [true,false]){
            const adapt=renderer=>({liveImage:b=>renderer.liveImage({...b,side,wide},{})});
            const expected=await fixtures(adapt(before),theme).live();
            const current=fixtures(adapt(render),theme);
            for(let pass=0;pass<2;pass++){
                assert.ok(expected?.length && Buffer.from(expected).equals(await current.live()),theme+" "+side+" wide="+wide);
            }
        }
    }
    console.log("8 additional live band checks passed");
    console.log(count,"theme fixtures byte-identical on both passes");
}
compare().catch(error=>{console.error(error);process.exitCode=1;});
