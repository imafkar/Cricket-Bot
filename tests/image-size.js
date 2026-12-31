/** [width, height] of a lossless WebP or PNG. */
function size(data) {
    const kind = data.toString("latin1", 12, 16);
    if (kind === "VP8L") {
        const bits = data.readUInt32LE(21);
        return [(bits & 0x3fff) + 1, (bits >>> 14 & 0x3fff) + 1];
    }
    // The extended layout carries a colour profile before the same lossless data.
    if (kind === "VP8X" && data.includes("VP8L")) return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
    if (data.toString("latin1", 1, 4) !== "PNG") throw new Error("Not a lossless card");
    return [data.readUInt32BE(16), data.readUInt32BE(20)];
}
module.exports = { size };
