// Only a resolved numeric ID travels to the graphics workers and match archive.
const names = ["Premier", "International", "Midnight Gold", "Elite", "MW Signature"];
const DEFAULT = 5;
function parse(value) {
    if (/^0?[1-5]$/.test(String(value))) return Number(value);
    return names.findIndex(name=>name.toLowerCase()===String(value).toLowerCase())+1;
}
const id = value => parse(value) || DEFAULT;
const title = value => "0"+id(value)+" · "+names[id(value)-1];
const options = current => names.map((name,i)=>({label:title(i+1),value:String(i+1),default:id(current)===i+1}));
module.exports={names,DEFAULT,parse,id,title,options};
