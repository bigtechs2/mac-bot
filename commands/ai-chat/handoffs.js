/**
 * HANDOFFS — Owner: list pending handoffs
 *
 * Usage:
 *   .handoffs           → list chats zenye AI OFF
 *   .handoffs clear     → ondoa (re-enable) handoffs zote (owner only)
 *   .handoffs <number>  → details za handoff moja (kwa index)
 *   .handoffs stats     → analytics ya handoffs
 *
 * Owner only. Ina-list chats zenye Toggle.enabled = false (per-chat).
 */

const { connectDB, Toggle, Message } = require('../../lib/db');
const logger = require('../../lib/logger');

module.exports = {
    name: "handoffs",
    aliases: ["pending", "requests", "handoff"],
    category: "ai-chat",
    permissions: { coin: 0 },

    code: async (ctx) => {
        try {
            await connectDB();

            const senderJid = ctx._msg.key.remoteJid;
            const senderNumber = senderJid.split('@')[0].replace(/\D/g, '');
            const arg = (ctx.args[0] || '').toLowerCase();

            // ── Owner check ──
            const ownerId = String(config.owner.id).replace(/\D/g, '');
            const isOwner = ctx._sender?.jid?.includes(ownerId)
                || senderNumber === ownerId
                || ctx._msg.key.fromMe === true;

            if (!isOwner) {
                return await ctx.reply(
                    tools.msg.info('Amri hii ni ya owner tu.')
                );
            }

            // ═══════════════════════════════════════════════════════
            // STATS
            // ═══════════════════════════════════════════════════════
            if (arg === 'stats') {
                return await ctx.reply(
                    tools.msg.info(await buildStats())
                );
            }

            // ═══════════════════════════════════════════════════════
            // CLEAR ALL
            // ═══════════════════════════════════════════════════════
            if (arg === 'clear' || arg === 'clearall') {
                const disabled = await Toggle.find({
                    enabled: false,
                    key: { $ne: 'global' }
                }).lean();

                if (!disabled.length) {
                    return await ctx.reply(
                        tools.msg.info('Hakuna pending handoffs.')
                    );
                }

                await Toggle.updateMany(
                    { enabled: false, key: { $ne: 'global' } },
                    {
                        enabled: true,
                        updatedBy: `owner-clear:${senderNumber}`,
                        updatedAt: new Date()
                    }
                );

                logger.info(`Handoffs cleared: ${disabled.length} chats by owner ${senderNumber}`);

                return await ctx.reply(
                    tools.msg.info(
                        `Handoffs ${disabled.length} zime-clear.\n\n` +
                        `AI imewashwa kwenye chats zote (isipokuwa global OFF).`
                    )
                );
            }

            // ═══════════════════════════════════════════════════════
            // DETAIL — .handoffs <index>
            // ═══════════════════════════════════════════════════════
            if (/^\d+$/.test(arg)) {
                const index = parseInt(arg) - 1;

                const disabled = await Toggle.find({
                    enabled: false,
                    key: { $ne: 'global' }
                })
                    .sort({ updatedAt: -1 })
                    .lean();

                if (index < 0 || index >= disabled.length) {
                    return await ctx.reply(
                        tools.msg.info(
                            `Index si sahihi. Tumia *${ctx.used.prefix}handoffs* kuona orodha.`
                        )
                    );
                }

                const toggle = disabled[index];
                const jid = toggle.key;
                const number = jid.split('@')[0].replace(/\D/g, '');

                // Load recent messages (last 6 turns)
                const recent = await Message.find({ jid })
                    .sort({ createdAt: -1 })
                    .limit(6)
                    .lean();

                const contextLines = recent
                    .reverse()
                    .map(m => {
                        const prefix = m.role === 'user' ? '👤' : '🤖';
                        const content = m.content.length > 100
                            ? m.content.slice(0, 100) + '...'
                            : m.content;
                        return `${prefix} ${content}`;
                    })
                    .join('\n\n');

                const details =
                    `*Handoff #${index + 1}*\n\n` +
                    `*Namba:* +${number}\n` +
                    `*wa.me:* wa.me/${number}\n` +
                    `*Updated by:* ${toggle.updatedBy || 'unknown'}\n` +
                    `*Time:* ${formatTime(toggle.updatedAt)}\n\n` +
                    (contextLines
                        ? `*Recent conversation:*\n${contextLines}`
                        : '_Hakuna recent messages_');

                return await ctx.reply(tools.msg.info(details));
            }

            // ═══════════════════════════════════════════════════════
            // LIST (default)
            // ═══════════════════════════════════════════════════════

            const disabled = await Toggle.find({
                enabled: false,
                key: { $ne: 'global' }
            })
                .sort({ updatedAt: -1 })
                .lean();

            // Check global state
            const globalToggle = await Toggle.findOne({ key: 'global' }).lean();
            const globalEnabled = globalToggle?.enabled !== false;

            if (!disabled.length) {
                const globalNote = !globalEnabled
                    ? '\n\n*NOTE:* Global AI imezimwa (`.aion all` ku-washa).'
                    : '';

                return await ctx.reply(
                    tools.msg.info(
                        'Hakuna pending handoffs.\n\n' +
                        'Chats zote zina AI imewashwa.' + globalNote
                    )
                );
            }

            // Build list
            const listLines = [];
            for (let i = 0; i < disabled.length; i++) {
                const t = disabled[i];
                const number = t.key.split('@')[0].replace(/\D/g, '');
                const time = formatRelativeTime(t.updatedAt);
                const by = t.updatedBy || 'unknown';
                const byLabel = by === 'handoff'
                    ? '🤖 auto'
                    : by.startsWith('command:')
                        ? `👤 ${by.replace('command:', '')}`
                        : by.startsWith('owner:')
                            ? '👑 owner'
                            : by;

                listLines.push(
                    `*${i + 1}.* wa.me/${number}\n` +
                    `   ${byLabel} · ${time}`
                );
            }

            const summary =
                `*Pending Handoffs (${disabled.length})*\n\n` +
                `${listLines.join('\n\n')}\n\n` +
                `━━━━━━━━━━━━━━━\n` +
                `*Commands:*\n` +
                `${ctx.used.prefix}${ctx.used.command} <number> — details\n` +
                `${ctx.used.prefix}${ctx.used.command} stats — analytics\n` +
                `${ctx.used.prefix}${ctx.used.command} clear — washa wote\n\n` +
                (!globalEnabled
                    ? `⚠️ Global AI imezimwa — \`${ctx.used.prefix}aion all\` ku-washa.`
                    : '');

            // ── Send rich message ──
            const botPP = await ctx.core
                .profilePictureUrl(ctx.core.user.id.replace(/:\d+@/, '@'), 'image')
                .catch(() => config.bot.thumbnail);

            const rich = new AIRich(ctx.core)
                .setTitle(`Pending Handoffs`)
                .addText(summary.trim())
                .addTip(`_${disabled.length} chat${disabled.length === 1 ? '' : 's'} zinahitaji msaada_`)
                .addSource([
                    {
                        icon: botPP,
                        url: `https://wa.me/${config.owner.id}`,
                        title: config.bot.name,
                        subtitle: 'Owner dashboard'
                    }
                ])
                .addSuggest([
                    `${ctx.used.prefix}${ctx.used.command} stats`,
                    `${ctx.used.prefix}${ctx.used.command} clear`,
                    `${ctx.used.prefix}services`
                ])
                .setFooter(config.msg?.footer || config.bot.name);

            await rich.send(senderJid, { quoted: ctx._msg });

        } catch (error) {
            logger.error(`handoffs error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════

function formatTime(date) {
    if (!date) return 'unknown';
    const d = new Date(date);
    return d.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

function formatRelativeTime(date) {
    if (!date) return 'unknown';

    const diff = Date.now() - new Date(date).getTime();
    const min = Math.floor(diff / 60000);
    const hr = Math.floor(diff / 3600000);
    const day = Math.floor(diff / 86400000);

    if (min < 1) return 'just now';
    if (min < 60) return `${min}m ago`;
    if (hr < 24) return `${hr}h ago`;
    if (day < 7) return `${day}d ago`;

    return formatTime(date).split(' ')[0];
}

async function buildStats() {
    const [disabled, global, allToggles] = await Promise.all([
        Toggle.countDocuments({ enabled: false, key: { $ne: 'global' } }),
        Toggle.findOne({ key: 'global' }).lean(),
        Toggle.countDocuments({ key: { $ne: 'global' } })
    ]);

    const globalEnabled = global?.enabled !== false;

    // Breakdown by updatedBy
    const handoffs = await Toggle.find({
        enabled: false,
        key: { $ne: 'global' }
    }).lean();

    let byAuto = 0, byCommand = 0, byOwner = 0, byOther = 0;
    const last24h = Date.now() - 24 * 60 * 60 * 1000;
    let recentCount = 0;

    for (const t of handoffs) {
        const by = t.updatedBy || '';
        if (by === 'handoff') byAuto++;
        else if (by.startsWith('command:')) byCommand++;
        else if (by.startsWith('owner')) byOwner++;
        else byOther++;

        if (t.updatedAt && new Date(t.updatedAt).getTime() > last24h) recentCount++;
    }

    return (
        `*Handoff Stats*\n\n` +
        `*Total pending:* ${disabled}\n` +
        `*Last 24h:* ${recentCount}\n` +
        `*Total chats tracked:* ${allToggles}\n\n` +
        `*Global AI:* ${globalEnabled ? '✅ ON' : '❌ OFF'}\n\n` +
        `*Breakdown (by trigger):*\n` +
        `• 🤖 Auto (AI handoff): ${byAuto}\n` +
        `• 👤 Command (.aioff): ${byCommand}\n` +
        `• 👑 Owner: ${byOwner}\n` +
        (byOther ? `• ❓ Other: ${byOther}\n` : '')
    );
}
