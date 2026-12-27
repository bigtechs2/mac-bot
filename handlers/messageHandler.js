const config = require('../config/config.json');
const { connectDB } = require('../lib/db');
const { runAutoReply } = require('./autoReply');

// ── Greeting patterns (whole message only) ──
const GREETING_PATTERNS = [
    /^(hi|hello|hey|habari|mambo|salama|start|menu|help)$/i,
    /^(good\s+(morning|afternoon|evening))$/i,
    /^(habari\s+(ya|za)\s*\S+)$/i,
    /^(mambo\s+vip[i]?)$/i,
    /^\/?start$/i
];

function isGreeting(text) {
    if (!text) return false;
    return GREETING_PATTERNS.some(p => p.test(text.trim()));
}

function extractText(msg) {
    const m = msg?.message;
    if (!m) return '';

    return (
        m.conversation ||
        m.extendedTextMessage?.text ||
        m.imageMessage?.caption ||
        m.videoMessage?.caption ||
        ''
    );
}

async function runCommand(ctx, cmd, args, prefix, commandName) {
    ctx.args = args;
    ctx.used = { prefix, command: commandName };

    try {
        return await cmd.code(ctx);
    } catch (err) {
        console.log(`[handler] command "${commandName}" error:`, err.message);
        if (typeof tools?.cmd?.handleError === 'function') {
            try {
                await tools.cmd.handleError(ctx, err, true);
            } catch {}
        }
    }
}

async function handleMessage(ctx) {
    try {
        await connectDB();

        const msg = ctx._msg;
        const jid = msg?.key?.remoteJid;

        // ── Filters ──
        if (!jid) return;
        if (msg.key.fromMe) return;
        if (jid === 'status@broadcast') return;

        const isGroup = jid.endsWith('@g.us');
        const text = extractText(msg).trim();
        if (!text) return;

        const prefix = config.system.prefix;

        // ── 1. Command routing ──
        if (text.startsWith(prefix)) {
            const afterPrefix = text.slice(prefix.length).trim();
            const [commandName, ...argParts] = afterPrefix.split(/\s+/);
            const commandLower = commandName.toLowerCase();

            const cmd = commands.get(commandLower)
                     || commands.get(aliases.get(commandLower));

            if (cmd) {
                return await runCommand(ctx, cmd, argParts, prefix, commandName);
            }

            return; // unknown command — silent
        }

        // ── 2. Groups — ignore non-command messages ──
        if (isGroup) return;

        // ── 3. Greeting → welcome flow ──
        if (isGreeting(text)) {
            const welcomeCmd = commands.get('welcome');
            if (welcomeCmd) {
                return await runCommand(ctx, welcomeCmd, [], prefix, 'welcome');
            }
        }

        // ── 4. AI auto-reply (delegates to autoReply.js) ──
        return await runAutoReply(ctx, text);

    } catch (err) {
        console.log('[handler] fatal error:', err.message);
        console.log(err.stack);
    }
}

module.exports = { handleMessage, isGreeting, extractText };
