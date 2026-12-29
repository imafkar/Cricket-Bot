// Read only the MW symbol above the wordmark. Cache one transparent stencil
// per ink colour in each render worker, independent of card dimensions.
const fs = require("node:fs");
const path = require("node:path");
const marks = new Map();

function symbol(ink) {
    if (marks.has(ink)) return marks.get(ink);
    const { Image, createCanvas } = require("@napi-rs/canvas");
    const source = new Image();
    source.src = fs.readFileSync(path.join(__dirname, "../assets/brand/mid-wicket.png"));
    const mark = createCanvas(656, 344);
    const ctx = mark.getContext("2d");
    ctx.drawImage(source, -296, -418);
    // Navy has near-zero red. Use the red signal as coverage to preserve
    // antialiasing on the thin seams without leaving a blue fringe.
    const pixels = ctx.getImageData(0, 0, mark.width, mark.height);
    const { data } = pixels;
    for (let i = 0; i < data.length; i += 4) {
        data[i + 3] = (data[i] - 6) * 255 / 243;
    }
    ctx.putImageData(pixels, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, mark.width, mark.height);
    marks.set(ink, mark);
    return mark;
}

module.exports = function brand(g, x, y, height, ink = "#ffffff") {
    const mark = symbol(ink);
    const h = height * 0.8;
    g.save();
    g.imageSmoothingQuality = "high";
    g.drawImage(mark, x + height * 0.21, y + height * 0.1, h * mark.width / mark.height, h);
    g.restore();
};
