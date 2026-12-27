/**
 * MACDESIGNER DIGITAL SERVICE — WhatsApp Bot
 *
 * Entry point. Inaanza:
 * 1. Load .env
 * 2. Setup globals (AIRich, config)
 * 3. Connect MongoDB
 * 4. Verify Google auth
 * 5. Load commands
 * 6. Start Baileys connection (inatumia framework yako)
 */

require('dotenv').config();

// ═══════════════════════════════════════════════════════════
// 1. GLOBALS
// ═══════════════════════════════════════════════════════════

const logger = require('./lib/logger');

// Config
global.config = require('./config/config.json');

// Nixcode builders (AIRich, Button, etc.)
try {
    const nixcode = require('./lib/nixcode');
    global.AIRich   = nixcode.AIRich;
    global.Button   = nixcode.Button;
    global.ButtonV2 = nixcode.ButtonV2;
    global.Carousel = nixcode.Carousel;
    global.Toolkit  = nixcode.Toolkit;
    logger.info('Nixcode builders loaded');
} catch (err) {
    logger.error('Nixcode load failed', { error: err.message });
    process.exit(1);
}

// Framework globals (kama unatumia framework yako)
// global.tools = require('./framework/tools');
// global.cmd = ...;

// ═══════════════════════════════════════════════════════════
// 2. CORE MODULES
// ═══════════════════════════════════════════════════════════

const { connectDB } = require('./lib/db');
const { verifyGoogleAuth, isGoogleConfigured } = require('./lib/google');
const { loadCommands } = require('./handlers/commandLoader');
const { handleMessage } = require('./handlers/messageHandler');
const { isAutoReplyAvailable } = require('./handlers/autoReply');

// ═══════════════════════════════════════════════════════════
// 3. BOOT
// ═══════════════════════════════════════════════════════════

async function boot() {
    logger.info('═══════════════════════════════════════════════════════');
    logger.info(`  ${config.bot.name}`);
    logger.info(`  Owner: ${config.owner.id}`);
    logger.info('═══════════════════════════════════════════════════════');

    // ── MongoDB ──
    try {
        await connectDB();
        logger.info('MongoDB connected');
    } catch (err) {
        logger.error('MongoDB connect failed', { error: err.message });
        logger.error('Bot haiwezi kuendelea bila DB. Check MONGO_URI.');
        process.exit(1);
    }

    // ── Google (optional — bot inaendelea hata bila) ──
    if (isGoogleConfigured()) {
        const status = await verifyGoogleAuth();
        if (status.ok) {
            logger.info(`Google auth OK: ${status.email}`);
        } else {
            logger.warn(`Google auth FAIL: ${status.error}`);
            logger.warn('Calendar/Drive/Gmail commands zitakataa kufanya kazi');
        }
    } else {
        logger.warn('Google credentials hazipo — Calendar/Drive/Gmail zimezimwa');
    }

    // ── Commands ──
    const { commands, aliases } = loadCommands();
    if (commands.size === 0) {
        logger.warn('Hakuna commands zilizo-load. Check commands/ folder.');
    } else {
        logger.info(`Commands loaded: ${commands.size} (${aliases.size} aliases)`);
    }

    // ── AI auto-reply check ──
    if (!isAutoReplyAvailable()) {
        logger.warn('AI auto-reply haipatikani — ai command haipo?');
    }

    // ═══════════════════════════════════════════════════════
    // 4. START BAILEYS (framework yako)
    // ═══════════════════════════════════════════════════════

    // ⚠️ Hapa ndipo unapoweka Baileys connection yako iliyopo.
    // Framework yako (from flux.js) ina `conn`, `ctx.core`, `tools`, `ctx.reply`.
    // Ongeza `messages.upsert` handler inayoiita `handleMessage(ctx)`.

    startBaileys();

    logger.info('Bot tayari ✅');
}

// ═══════════════════════════════════════════════════════════
// 5. BAILEYS CONNECTION (framework yako)
// ═══════════════════════════════════════════════════════════

function startBaileys() {
    // ── OPTION A: Framework yako iliyopo ──
    // Kama una framework yako (from flux.js), iite hapa:

    // const { startBot } = require('./framework/connection');
    // const conn = await startBot({
    //     onMessage: handleMessage
    // });

    // ── OPTION B: Manual Baileys ──
    // const makeWASocket = require('baileys').default;
    // const { useMultiFileAuthState, DisconnectReason } = require('baileys');
    // const conn = makeWASocket({ ... });
    //
    // conn.ev.on('messages.upsert', async ({ messages, type }) => {
    //     if (type !== 'notify') return;
    //
    //     for (const msg of messages) {
    //         const jid = msg.key.remoteJid;
    //         if (!jid || msg.key.fromMe || jid === 'status@broadcast') continue;
    //
    //         const ctx = {
    //             _msg: msg,
    //             _sender: msg.key.participant || jid,
    //             core: conn,
    //             reply: async (text, opts = {}) => {
    //                 return conn.sendMessage(jid, { text }, { quoted: msg, ...opts });
    //             },
    //             used: { prefix: config.system.prefix, command: '' }
    //         };
    //
    //         await handleMessage(ctx);
    //     }
    // });

    logger.warn('Baileys connection haija-configured — weka connection yako hapa');
    logger.warn('Wakati wa ku-test: tumia console/simulation');
}

// ═══════════════════════════════════════════════════════════
// 6. PROCESS HANDLERS
// ═══════════════════════════════════════════════════════════

process.on('uncaughtException', (err) => {
    logger.error('uncaughtException', { error: err.message, stack: err.stack });
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('unhandledRejection', { reason: String(reason) });
});

process.on('SIGINT', () => {
    logger.info('SIGINT — bot inazima...');
    process.exit(0);
});

process.on('SIGTERM', () => {
    logger.info('SIGTERM — bot inazima...');
    process.exit(0);
});

// ═══════════════════════════════════════════════════════════
// 7. RUN
// ═══════════════════════════════════════════════════════════

boot().catch((err) => {
    logger.error('boot failed', { error: err.message, stack: err.stack });
    process.exit(1);
});
