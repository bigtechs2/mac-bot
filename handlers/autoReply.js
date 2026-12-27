const { connectDB, Toggle } = require('../lib/db');

/**
 * Check kama AI ipo enabled kwenye chat hii
 * @param {string} jid - Chat JID
 * @returns {Promise<boolean>}
 */
async function isAIEnabled(jid) {
    await connectDB();

    const [global, perChat] = await Promise.all([
        Toggle.findOne({ key: 'global' }).lean(),
        Toggle.findOne({ key: jid }).lean()
    ]);

    return (global?.enabled !== false) && (perChat?.enabled !== false);
}

/**
 * Run AI command for a message
 * - Checks toggle
 * - Runs ai.code(ctx) safely
 *
 * @param {object} ctx - Baileys context
 * @param {string} text - Extracted text
 * @param {object} [options]
 * @param {function} [options.onDisabled] - Callback kama AI imezimwa (optional)
 * @returns {Promise<boolean>} - true if handled, false if skipped
 */
async function runAutoReply(ctx, text, { onDisabled } = {}) {
    if (!text || !text.trim()) return false;

    const jid = ctx._msg?.key?.remoteJid;
    if (!jid) return false;

    // ── Toggle check ──
    let enabled;
    try {
        enabled = await isAIEnabled(jid);
    } catch (err) {
        console.log('[autoReply] toggle check failed:', err.message);
        return false;
    }

    if (!enabled) {
        if (typeof onDisabled === 'function') {
            try { await onDisabled(ctx); } catch {}
        }
        return false; // AI silent — human replies
    }

    // ── AI command ──
    const aiCmd = commands.get('ai');
    if (!aiCmd || typeof aiCmd.code !== 'function') {
        console.log('[autoReply] ai command haipo — skip');
        return false;
    }

    // ── Prepare ctx for ai.js ──
    ctx.args = text.trim().split(/\s+/);
    ctx.used = {
        prefix: config?.system?.prefix || '.',
        command: 'ai'
    };

    try {
        await aiCmd.code(ctx);
        return true;
    } catch (err) {
        console.log('[autoReply] ai error:', err.message);
        if (typeof tools?.cmd?.handleError === 'function') {
            try {
                await tools.cmd.handleError(ctx, err, true);
            } catch {}
        }
        return false;
    }
}

/**
 * Check kama AI inaweza kujibu (configured properly)
 * - ai command ipo
 * - toggle mechanism ipo
 */
function isAutoReplyAvailable() {
    return Boolean(commands?.get?.('ai'));
}

module.exports = {
    isAIEnabled,
    runAutoReply,
    isAutoReplyAvailable
};
