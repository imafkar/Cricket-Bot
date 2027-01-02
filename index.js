require("dotenv").config({ path: require("node:path").join(__dirname, ".env"), quiet: true });

const { Client, GatewayIntentBits, Events, Partials, ActivityType } = require("discord.js");
const config = require("./config");
const db = require("./database/db");
const store = require("./systems/lobbies");
const flow = require("./systems/flow");
const setup = require("./systems/setup");
const discord = require("./systems/discord");
const graphics = require("./utils/graphics");
const metrics = require("./utils/metrics");
const { handleCommand } = require("./commands");
const prefix=require("./commands/prefix");
const { handleInteraction } = require("./commands/buttons");

if (!process.env.DISCORD_TOKEN?.trim() || process.env.DISCORD_TOKEN === "paste-your-bot-token-here") {
    console.error("❌ No bot token found. Copy .env.example to .env and paste your token into it.");
    process.exit(1);
}

const client = new Client({
    rest: { globalRequestsPerSecond: config.REST_BUDGET },
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages
    ],
    partials: [Partials.Channel],
    // Nothing the bot repeats back, like a team name, can ping @everyone or a role.
    allowedMentions: { parse: ["users"], repliedUser: false }
});
discord.setClient(client);
require("./systems/traffic").enable();
client.rest.on("response", () => metrics.count("rest"));
client.rest.on("rateLimited", () => metrics.count("limited"));
if (!db.open()) process.exit(1);
let ready = false;

client.once(Events.ClientReady, async () => {
    console.log(`🏏 Mid Wicket online as ${client.user.tag}`);
    client.user.setActivity("Mention me with help to play", { type: ActivityType.Custom });
    // Install missing application icons without delaying lobby recovery.
    if (process.env.CRICKET_TEXT_ONLY !== "1") {
        try {
            const manager = client.application.emojis;
            const emojis = await manager.fetch();
            require("./utils/over").useEmojis(emojis);
            const signature = require("./utils/signature");
            if (process.env.MW_EMOJI_UPLOAD === "0") signature.useEmojis(emojis);
            else signature.install(manager, emojis).catch(error =>
                console.warn("Mid Wicket icons incomplete. Using fallback controls.", error.code || error.name));
        }
        catch { console.warn("Using built-in over tiles."); }
    }
    for (const lobby of db.loadFinished(config.FINISHED_TTL_MS)) store.remember(lobby);
    await graphics.start(config.RENDER_WORKERS);
    const saved = db.loadLobbies();
    for (const lobby of saved) {
        store.registerSaved(lobby);
        const channel = await client.channels.fetch(lobby.channelId).catch(() => null);
        if (channel) require("./systems/permissions").report(channel);
    }
    metrics.start(store.playing);
    ready = true;
    await Promise.allSettled(saved.map(async lobby => {
        if (!store.isCurrent(lobby)) return;
        await setup.restore(lobby).catch(error => console.error("Could not restore a match:", error));
    }));
    if (ready) require("./systems/leaderboardNames").migrateUsernames(client.users)
        .then(counts => console.log("Leaderboard usernames", counts))
        .catch(error => console.warn("Leaderboard username migration interrupted. Will resume on restart.", error.code || error.name));
});

const handleDM = require("./systems/dm");

client.on(Events.MessageCreate, async message => {
    if (!ready || message.author.bot) return;
    try {
        if (!message.guild) return await handleDM(message);
        const lobby = store.lobbies.get(message.channel.id);
        if (lobby) flow.noteChatter(lobby);
        const command=prefix.parse(message);
        if(command!==null)await handleCommand(message,command);
    } catch (error) {
        console.error("Command error:", error);
        await message.channel.send("Something went wrong with that command. The details are in the bot's terminal.").catch(() => {});
    }
});
client.on(Events.InteractionCreate, i => ready && handleInteraction(i));
client.on(Events.Error, error => console.error("Discord error:", error.message));

// Last line of defence: log it and keep every other match running.
process.on("unhandledRejection", error => console.error("Unhandled error:", error));
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        ready = false;
        for (const lobby of store.lobbies.values()) flow.clearTimers(lobby);
        db.close();
        Promise.allSettled([graphics.stop(),client.destroy()]).finally(() => process.exit(0));
    });
}

client.login(process.env.DISCORD_TOKEN).catch(error => {
    console.error("❌ Could not log in:", error.message);
    if (/token/i.test(error.message)) console.error("Check the token in .env.");
    if (/intents/i.test(error.message)) console.error("Turn on Message Content Intent for your bot in the Discord Developer Portal.");
    process.exit(1);
});
