const config = require('../config/config.json');
const { connectDB, Message, Toggle } = require('./db');

// ── Patterns za maneno ya mteja yanayoanzisha handoff ──
const USER_HANDOFF_PATTERNS = [
    /nataka\s+mtaalamu/i,
    /\bmtaalamu\b/i,
    /talk\s+to\s+(?:a\s+)?human/i,
    /human\s+agent/i,
    /real\s+person/i,
    /\bniite\b/i,
    /call\s+me/i,
    /piga\s+simu/i,
    /customer\s+care/i,
    /mhudumu/i,
    /representative/i,
    /nataka\s+kuzungumza\s+na\s+binadamu/i,
    /\bbinadamu\b/i,
    /speak\s+to\s+someone/i,
    /connect\s+me\s+to/i,
    /nisaidie\s+na\s+mtu/i,
    /\bagent\b/i,
    /help\s+me\s+personally/i,
    /operator/i
];

// ── Patterns za AI yenyewe ikisema itahandoff ──
const AI_HANDOFF_PATTERNS = [
    /nitakuunganisha\s+na\s+mtaalamu/i,
    /nitakuunganisha\s+na\s+team/i,
    /nitakuunganisha\s+na\s+wataalamu/i,
    /i['']?ll\s+connect\s+you\s+with\s+(?:a\s+|our\s+)?(?:team|human|agent|specialist|colleague)/i,
    /connect\s+you\s+with\s+our\s+team/i,
    /will\s+get\s+back\s+to\s+you/i,
    /nitakurudia/i,
    /nitawasiliana\s+nawe/i
];

// ── Helper: owner JID (ina-handle format zote) ──
function ownerJid() {
    const id = String(config.owner.id || '').replace(/^\+/, '');
    return id.includes('@') ? id : `${id}@s.whatsapp.net`;
}

// ── Helper: clean phone number ──
function cleanPhone(jid) {
    return String(jid || '').replace('@s.whatsapp.net', '').replace(/\D/g, '');
}

/**
 * Check kama ujumbe wa mteja unaonyesha anataka mtaalamu
 * @param {string} text
 * @returns {boolean}
 */
function detectUserHandoff(text) {
    if (!text || !config.handoff?.autoDetect) return false;
    return USER_HANDOFF_PATTERNS.some(pattern => pattern.test(text));
}

/**
 * Check kama AI reply yenyewe inaonyesha itahandoff
 * @param {string} reply
 * @returns {boolean}
 */
function detectAIHandoff(reply) {
    if (!reply) return false;
    return AI_HANDOFF_PATTERNS.some(pattern => pattern.test(reply));
}

/**
 * Trigger handoff:
 * 1. Disable AI kwenye chat hii
 * 2. Reply kwa mteja (kama sio silent)
 * 3. Notify owner (DM) na maelezo
 * 4. Tuma context ya mazungumzo (turns za mwisho)
 *
 * @param {object} ctx - Baileys context
 * @param {string} reason - Sababu ya handoff
 * @param {string} lastMessage - Ujumbe wa mwisho wa mteja
 * @param {boolean} silent - Usimtumie mteja reply ya "subiri mtaalamu"
 * @returns {Promise<boolean>}
 */
async function triggerHandoff({ ctx, reason, lastMessage, silent = false }) {
    try {
        await connectDB();

        const senderJid = ctx._msg.key.remoteJid;
        const senderNumber = cleanPhone(senderJid);
        const senderName = ctx._msg.pushName || 'Customer';

        // ── 1. Zima AI kwenye chat hii ──
        await Toggle.findOneAndUpdate(
            { key: senderJid },
            { enabled: false, updatedBy: 'handoff', updatedAt: new Date() },
            { upsert: true }
        );

        // ── 2. Reply kwa mteja (isipokuwa silent) ──
        if (!silent) {
            await ctx.reply(
                tools.msg.info(
                    `Sawa, ${senderName}. Nitakuunganisha na mtaalamu wetu.\n\n` +
                    `Tafadhali subiri kidogo - atakujibu hapa hapa.`
                )
            );
        }

        // ── 3. Notify owner (DM) ──
        if (config.handoff?.notifyOwner) {
            const ownerMsg =
                `HANDOFF NOTIFICATION\n\n` +
                `Mteja: ${senderName}\n` +
                `Namba: wa.me/${senderNumber}\n` +
                `Sababu: ${reason}\n\n` +
                `Ujumbe wa mwisho:\n${lastMessage || '(hakuna)'}\n\n` +
                `━━━━━━━━━━━━━━━\n` +
                `AI imezimwa kwenye chat hii.\n` +
                `Fungua chat: https://wa.me/${senderNumber}\n` +
                `Kuwasha tena: ${config.system.prefix}aion`;

            try {
                await ctx.core.sendMessage(ownerJid(), { text: ownerMsg });
            } catch (err) {
                console.log('[handoff] owner notify failed:', err.message);
            }
        }

        // ── 4. Tuma context ya mazungumzo ──
        if (config.handoff?.sendContext) {
            try {
                const turns = config.handoff?.contextTurns || 6;
                const recent = await Message.find({ jid: senderJid })
                    .sort({ createdAt: -1 })
                    .limit(turns)
                    .lean();

                if (recent.length > 0) {
                    const context = recent
                        .reverse()
                        .map(m => `${m.role === 'user' ? 'Mteja' : 'Bot'}: ${m.content}`)
                        .join('\n\n');

                    await ctx.core.sendMessage(ownerJid(), {
                        text: `Recent conversation (context):\n\n${context}`
                    });
                }
            } catch (err) {
                console.log('[handoff] context load failed:', err.message);
            }
        }

        console.log(`[handoff] triggered for ${senderNumber} - ${reason}`);
        return true;

    } catch (err) {
        console.log('[handoff] trigger failed:', err.message);
        return false;
    }
}

/**
 * Manually re-enable AI kwenye chat (kwa owner command .aion)
 * (Helper - unaweza kutumia Toggle moja kwa moja kwenye aion.js)
 */
async function reenableAI(jid, by = 'owner') {
    await connectDB();
    await Toggle.findOneAndUpdate(
        { key: jid },
        { enabled: true, updatedBy: by, updatedAt: new Date() },
        { upsert: true }
    );
}

/**
 * Get list ya chats zote zenye AI imezimwa (pending handoffs)
 * @returns {Promise<Array>}
 */
async function listPendingHandoffs() {
    await connectDB();
    return Toggle.find({
        enabled: false,
        key: { $ne: 'global' }
    })
        .sort({ updatedAt: -1 })
        .lean();
}

module.exports = {
    detectUserHandoff,
    detectAIHandoff,
    triggerHandoff,
    reenableAI,
    listPendingHandoffs,
    USER_HANDOFF_PATTERNS,
    AI_HANDOFF_PATTERNS
};
