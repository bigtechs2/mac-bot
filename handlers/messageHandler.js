const config = require('../config/config.json');
const { connectDB, Toggle } = require('../lib/db');

// ── Greeting patterns (whole message only) ──
const GREETING_PATTERNS = [
    /^(hi|hello|hey|habari|mambo|salama|start|menu|help)$/i,
    /^(good\s+(morning|afternoon|evening))$/i,
    /^(habari\s+(ya|za)\s*\S+)$/i,
    /^(mambo\s+vip[i]?)$/i,
    /^\/?start$/i
];

/**
 * Check kama ujumbe ni pure greeting (whole message)
 */
function isGreeting(text) {
    if (!text) return false;
    return GREETING_PATTERNS.some(p => p.test(text.trim()));
}

/**
 * Extract text from message (conversation, extended, captions)
 */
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

/**
 * Run a command safely (catch errors)
 */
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

/**
 * Main message handler
 * Called from Baileys on every incoming message
 */
async function handleMessage(ctx) {
    try {
        await connectDB();

        const msg = ctx._msg;
        const jid = msg?.key?.remoteJid;

        // ── Filters ──
        if (!jid) return;
        if (msg.key.fromMe) return;                          // ignore own messages
        if (jid === 'status@broadcast') return;              // ignore status updates

        const isGroup = jid.endsWith('@g.us');
        const text = extractText(msg).trim();

        if (!text) return; // media without caption — skip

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

            // Unknown command — silent ignore
            return;
        }

        // ── 2. Groups — ignore non-command messages ──
        if (isGroup) return;

        // ── 3. Greeting → welcome flow ──
        if (isGreeting(text)) {
            const welcomeCmd = commands.get('welcome');
            if (welcomeCmd) {
                return await runCommand(ctx, welcomeCmd, [], prefix, 'welcome');
            }
            // Welcome command not loaded — fall through to AI
        }

        // ── 4. Toggle check (AI on/off) ──
        const [global, perChat] = await Promise.all([
            Toggle.findOne({ key: 'global' }).lean(),
            Toggle.findOne({ key: jid }).lean()
        ]);

        const enabled = (global?.enabled !== false) && (perChat?.enabled !== false);
        if (!enabled) return; // AI silent — human replies

        // ── 5. Route to AI chat ──
        const aiCmd = commands.get('ai');
        if (aiCmd) {
            return await runCommand(ctx, aiCmd, text.split(/\s+/), prefix, 'ai');
        }

    } catch (err) {
        console.log('[handler] fatal error:', err.message);
        console.log(err.stack);
    }
}

module.exports = { handleMessage, isGreeting, extractText };
