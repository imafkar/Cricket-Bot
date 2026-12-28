const store = require("./lobbies");
const flow = require("./flow");

module.exports = async function handleDM(message) {
    const parts = message.content.trim().match(/^(?:([a-f0-9]+-\d+[BC])\s+)?(\d{1,2})$/i);
    if (!parts) return;
    const games = [...store.lobbies.values()].filter(lobby => flow.isWaitingFor(lobby, message.author.id)
        && (!parts[1] || flow.pickCode(lobby).toLowerCase() === parts[1].toLowerCase()));
    if (games.length !== 1) {
        const list = games.slice(0, 10).map(l => "<#" + l.channelId + ">  `" + flow.pickCode(l) + " 2`");
        return message.reply(games.length ? "Choose a match. Replace 2 with your pick.\n" + list.join("\n")
            : "No matching turn is open. Check the latest match card.");
    }
    const result = flow.submit(games[0], message.author.id, Number(parts[2]));
    if (result.error) await message.reply(result.error);
    else await message.react("✅");
};
