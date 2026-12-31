// Turns a finished canvas into the file sent to Discord. Lossless WebP holds exactly the same pixels
// as PNG but is smaller and quicker to make. MW_IMAGE_FORMAT=png switches back.
const config = require("../config");

const isWebp = data => data?.length > 12 && data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP";
let warned = false;

function encode(canvas) {
    if (config.IMAGE_FORMAT !== "png") {
        try {
            const data = canvas.toBuffer("image/webp", 100); // 100 = lossless
            if (isWebp(data)) return data;
        } catch { /* PNG below */ }
        if (!warned) console.warn("WebP unavailable. Using PNG cards.");
        warned = true;
    }
    return canvas.toBuffer("image/png");
}

/** Names a card after what it really contains, since any single card can fall back to PNG. */
const fileName = (data, name) => name + (isWebp(data) ? ".webp" : ".png");

module.exports = { encode, fileName };
