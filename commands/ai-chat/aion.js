/**
 * AION — Washa AI chat
 *
 * Usage:
 *   .aion        → washa AI kwenye chat hii
 *   .aion all    → washa AI GLOBAL (owner only)
 *
 * Baada ya kuwasha:
 * - AI inajibu tena kwenye chat
 * - Handoff state ina-clear
 * - Mteja anaweza kuendelea kuchat na AI
 */

const { connectDB, Toggle } = require('../../lib/db');
const logger = require('../../lib/logger');

module.exports = {
    name: "aion",
    aliases: ["boton", "washa", "aistart"],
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
            // GLOBAL ON (owner only)
            // ═══════════════════════════════════════════════════════
            if (arg === 'all' || arg === 'global') {
                if (!isOwner) {
                    return await ctx.reply(
                        tools.msg.info(
                            'Amri hii ni ya owner tu.\n\n' +
                            `Tumia *${ctx.used.prefix}${ctx.used.command}* (bila "all") kuwasha chat hii.`
                        )
                    );
                }

                await Toggle.findOneAndUpdate(
                    { key: 'global' },
                    {
                        enabled: true,
                        updatedBy: `owner:${senderNumber}`,
                        updatedAt: new Date()
                    },
                    { upsert: true }
                );

                logger.info(`AI GLOBAL ON by owner ${senderNumber}`);

                return await ctx.reply(
                    tools.msg.info(
                        'AI imewashwa GLOBAL.\n\n' +
                        'Wateja wote wanaweza kuchat na AI tena.\n' +
                        '(Chats ambazo zina per-chat OFF bado zimezimwa.)\n\n' +
                        `Zima tena: *${ctx.used.prefix}aioff all*`
                    )
                );
            }

            // ═══════════════════════════════════════════════════════
            // PER-CHAT ON
            // ═══════════════════════════════════════════════════════

            // ── Check kama tayari imewashwa ──
            const existing = await Toggle.findOne({ key: senderJid }).lean();

            if (!existing || existing.enabled === true) {
                return await ctx.reply(
                    tools.msg.info(
                        'AI tayari imewashwa kwenye chat hii.\n\n' +
                        `Zima: *${ctx.used.prefix}aioff*`
                    )
                );
            }

            // ── Washa AI kwenye chat ──
            await Toggle.findOneAndUpdate(
                { key: senderJid },
                {
                    enabled: true,
                    updatedBy: `command:${senderNumber}`,
                    updatedAt: new Date()
                },
                { upsert: true }
            );

            logger.info(`AI ON (per-chat): ${senderNumber}`);

            // ── Reply ──
            const replyText = isOwner
                ? 'AI imewashwa kwenye chat hii.\n\n' +
                  'Bot itajibu tena.\n' +
                  `Zima tena: *${ctx.used.prefix}aioff*`
                : 'AI imewashwa! 🎉\n\n' +
                  'Sasa unaweza kuuliza chochote — nitakujibu.\n\n' +
                  'Mfano:\n' +
                  '• "Naweza kusaidiwa vipi na HESLB?"\n' +
                  '• "Bei ya CV ni ngapi?"\n' +
                  '• "Naomba appointment"';

            await ctx.reply(tools.msg.info(replyText));

            // ── Kama ni group ──
            if (isGroup) {
                logger.info(`AI ON in group: ${senderJid}`);
            }

        } catch (error) {
            logger.error(`aion error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};
