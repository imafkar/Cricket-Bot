// Every number you might want to tune lives here.
module.exports = {
    RETRY_MS: 5000,
    MAX_RETRIES: 3,
    FINISHED_TTL_MS: 6 * 60 * 60 * 1000,
    DIFFICULTIES: ["normal", "hard", "expert", "easy"],
    PREFIX: "-",
    MIN_TEAM: 4,
    MAX_TEAM: 11,
    MAX_PLAYERS: 22,
    MAX_OVERS: 20,
    OVERS_CHOICES: [1, 2, 3, 5, 8, 10, 15, 20],

    LOBBY_TIMEOUT_MS: 15 * 60 * 1000,   // unused lobbies close after this
    TOSS_TIMEOUT_MS: 2 * 60 * 1000,
    PICK_TIMEOUT_MS: 30 * 1000,         // time to choose a number
    OPENERS_CHOICE_MS: 45 * 1000,       // captains choosing openers and the first bowler
    CHOICE_MS: 20 * 1000,               // captains choosing the next batter or bowler
    REMINDER_MS: 20 * 1000,             // "10 seconds left" nudge
    RENDER_WORKERS: Math.max(1, Math.min(6, require("node:os").availableParallelism() - 1)),
    REST_BUDGET: 45,                 // native Discord client guard, including ordinary commands
    CLOSING_BURST: 12,             // group compatible panels during simultaneous innings endings
    MESSAGE_BUDGET: 42,              // rolling second for channel messages, cleanup and turn DMs
    SLOT_RETRY_MS: 5000,             // retry overflow from an older checkpoint
    UPLOAD_CONCURRENCY: 12,
    IMAGE_FORMAT: process.env.MW_IMAGE_FORMAT === "png" ? "png" : "webp", // both are lossless
    IMAGE_CACHE_BYTES: 48 * 1024 * 1024,
    IMAGE_CACHE_MAX: 256,
    AVATAR_CACHE_MS: 10 * 60 * 1000,    // a changed avatar can take this long to appear
    AVATAR_RETRY_MS: 30 * 1000,         // wait this long after a failed download
    AVATAR_CACHE_MAX: 500,
    AVATAR_CACHE_BYTES: 64 * 1024 * 1024,
    QUIET_COUNTDOWN_AT: 100,           // from here, countdowns only use free edits and a new card arrives with its buttons open
    MAX_LIVE_MATCHES: 200,             // new games wait once this many are being played
    NEXT_BALL_MS: 3000,               // brief reveal before the next human pick
    BOT_BALL_DELAY_MS: 2000,            // pause between balls when only bots are involved
    CATCH_DELAY_MS: 1500,
    PAUSED_TIMEOUT_MS: 30 * 60 * 1000,  // a paused match is abandoned after this
    IDLE_BALLS_BEFORE_PAUSE: 8,         // everyone AFK this many balls in a row -> pause
    NOTICE_MS: 10 * 1000,               // how long small error notices stay visible

    WIDE_SCORE_STRIP: false,           // one continuous TV strip instead of two rows in chat
    REPOST_AFTER_MESSAGES: 5,           // move the live card down when chat buries it
    BATTER_AFK_RETIRE: 3,
    BATTER_AFK_OUT: 6,
    BOWLER_AFK_REPLACE: 3,
    KEEPER_CATCH_CHANCE: 0.5,
    RECONNECT_MS: 60000,
    AVAILABILITY_MS: 15000,
    RESCUE_MS: 60000,

    COLORS: {
        brand: 0x2F7651,
        teamA: 0xD81E4F,
        teamB: 0x3987E5,
        wicket: 0xC0392B,
        gold: 0xD6A85F,
        muted: 0x5B6B62
    }
};
