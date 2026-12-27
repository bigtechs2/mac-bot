/**
 * AIOFF — Zima AI chat
 *
 * Usage:
 *   .aioff        → zima AI kwenye chat hii
 *   .aioff all    → zima AI GLOBAL (owner only)
 *
 * Baada ya kuzima:
 * - AI haijibu kwenye chat (messageHandler ina-skip)
 * - Mteja akiandika, hai-pata reply (wewe unachat mwenyewe)
 * - Washa tena: .aion
 */

const { connectDB, Toggle, Message } = require('../../lib/db');
const logger = require('../../lib/logger');

module.exports = {
    name: "aioff",
    aliases: ["botoff", "zima"],
    category: "ai-chat",
    permissions: { coin: 0 },

    code: async (ctx) => {
        try {
            await connectDB();

            const senderJid = ctx._msg.key.remoteJid;
            const senderNumber = senderJid.split('@')[0].replace(/\D/g, '');
            const senderName = ctx._msg.pushName || 'User';
            const arg = (ctx.args[0] || '').toLowerCase();
            const isGroup = senderJid.endsWith('@g.us');

            // ── Owner check ──
            const ownerId = String(config.owner.id).replace(/\D/g, '');
            const isOwner = ctx._sender?.jid?.includes(ownerId)
                || senderNumber === ownerId
                || ctx._msg.key.fromMe === true;

            // ═══════════════════════════════════════════════════════
            // GLOBAL OFF (owner only)
            // ═══════════════════════════════════════════════════════
            if (arg === 'all' || arg === 'global') {
                if (!isOwner) {
                    return await ctx.reply(
                        tools.msg.info(
                            'Amri hii ni ya owner tu.\n\n' +
                            `Tumia *${ctx.used.prefix}${ctx.used.command}* (bila "all") kuzima chat hii.`
                        )
                    );
                }

                await Toggle.findOneAndUpdate(
                    { key: 'global' },
                    {
                        enabled: false,
                        updatedBy: `owner:${senderNumber}`,
                        updatedAt: new Date()
                    },
                    { upsert: true }
                );

                logger.info(`AI GLOBAL OFF by owner ${senderNumber}`);

                return await ctx.reply(
                    tools.msg.info(
                        'AI imezimwa GLOBAL.\n\n' +
                        'Wateja WOTE hawatajibiwa na AI kwenye chats zote.\n' +
                        'Bot bado ina-handle commands (mf. .appointment).\n\n' +
                        `Washa tena: *${ctx.used.prefix}aion all*`
                    )
                );
            }

            // ═══════════════════════════════════════════════════════
            // PER-CHAT OFF
            // ═══════════════════════════════════════════════════════

            // ── Check kama tayari imezimwa ──
            const existing = await Toggle.findOne({ key: senderJid }).lean();

            if (existing?.enabled === false) {
                return await ctx.reply(
                    tools.msg.info(
                        'AI tayari imezimwa kwenye chat hii.\n\n' +
                        `Washa tena: *${ctx.used.prefix}aion*`
                    )
                );
            }

            // ── Zima AI kwenye chat ──
            await Toggle.findOneAndUpdate(
                { key: senderJid },
                {
                    enabled: false,
                    updatedBy: `command:${senderNumber}`,
                    updatedAt: new Date()
                },
                { upsert: true }
            );

            logger.info(`AI OFF (per-chat): ${senderNumber}`);

            // ── Reply kwa mteja ──
            const replyText = isOwner
                ? 'AI imezimwa kwenye chat hii.\n\n' +
                  'Wewe (owner) unaweza kuchat mwenyewe sasa.\n' +
                  `Washa tena: *${ctx.used.prefix}aion*`
                : 'Asante kwa kuwasiliana nasi.\n\n' +
                  'Mtaalamu wetu atakujibu hivi punde.\n\n' +
                  'Kama unahitaji huduma za haraka, andika:\n' +
                  `• *${ctx.used.prefix}services* — huduma zetu\n` +
                  `• *${ctx.used.prefix}appointment* — book appointment`;

            await ctx.reply(tools.msg.info(replyText));

            // ── Kama ni group, onyesha context ──
            if (isGroup) {
                logger.info(`AI OFF in group: ${senderJid}`);
            }

        } catch (error) {
            logger.error(`aioff error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};
