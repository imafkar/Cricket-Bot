const config = require("../config");

/** Who is asking, in the shape the rest of the code uses. Works for messages and buttons. */
function userFrom(source) {
    const account = source.author || source.user;
    const permissions = source.member?.permissions;
    return {
        id: account.id,
        name: account.username,
        username: account.username,
        isAdmin: Boolean(source.guild?.ownerId === account.id || permissions?.has?.("Administrator")),
        avatar: account.displayAvatarURL?.({ size: 128, extension: "png", forceStatic: true }) || null
    };
}

const send = (message, payload) => require("../systems/discord").sendCommand(message.channel,payload);

/** A short notice that tidies itself away. */
async function notice(message, text) {
    const sent = await message.channel.send({ content: `⚠️ ${require("./prefix").examples(text,message.guildId||message.guild?.id)}`, allowedMentions: { parse: [] } });
    setTimeout(() => sent.delete().catch(() => {}), config.NOTICE_MS).unref?.();
}
const done = message => message.react("✅").catch(() => {});

/** Show the error if there is one, otherwise tick the message. */
async function settle(message, result) {
    if (result?.error) return notice(message, result.error);
    return done(message);
}

module.exports = { userFrom, send, notice, done, settle };
