// Shared by the offline toss animation and the two Discord emoji.
const brand = require("../utils/brand");
module.exports = function coinFace(g, size, heads) {
    g.save();
    for (const [inset,colour] of [[0,"#fff3a5"],[3,"#dd870a"],[6,"#ffda52"]]) {
        g.fillStyle = colour;
        g.beginPath();
        g.arc(0,0,size-inset,0,Math.PI*2);
        g.fill();
    }
    if (heads) brand(g,-32,-16,33,"#593400");
    else {
        g.fillStyle="#653600";
        g.font="bold 41px Score";
        g.textAlign="center";
        g.textBaseline="middle";
        g.fillText("T",0,0);
    }
    g.restore();
};
