/**
 * SERVICES — On-demand service menu
 *
 * Inaonyesha huduma zote za MACDESIGNER (kutoka config.services).
 * Tofauti na welcome.js:
 *   - Haisave CRM
 *   - Haitumii vCard
 *   - Inaonyesha menu tu
 *
 * Triggered by: .services / .huduma / .menu
 */

const logger = require('../../lib/logger');

module.exports = {
    name: "services",
    aliases: ["huduma", "offer", "menu", "msaada"],
    category: "macdesigner",
    permissions: { coin: 0 },

    code: async (ctx) => {
        try {
            const senderJid = ctx._msg.key.remoteJid;
            const senderName = ctx._msg.pushName || 'Customer';

            logger.info(`Services menu requested by ${senderJid.split('@')[0]}`);

            // ── Build service list kutoka config ──
            const services = config.services || [];

            if (!services.length) {
                return await ctx.reply(
                    tools.msg.info('Huduma hazipo kwenye config. Wasiliana na admin.')
                );
            }

            const serviceLines = services
                .map(s => `*${s.number}.* ${s.name}\n   ${s.description}`)
                .join('\n\n');

            const menuText =
                `*${config.bot.name} — Huduma Zetu*\n\n` +
                `${serviceLines}\n\n` +
                `━━━━━━━━━━━━━━━\n` +
                `*Namna ya kuanza:*\n` +
                `• Reply na *namba* ya huduma (mf. 1)\n` +
                `• Au eleza unachohitaji\n` +
                `• Kwa appointment: *${config.system.prefix}appointment*\n` +
                `• Kwa AI chat: andika swali lako moja kwa moja`;

            // ── Send rich message ──
            const botPP = await ctx.core
                .profilePictureUrl(ctx.core.user.id.replace(/:\d+@/, '@'), 'image')
                .catch(() => config.bot.thumbnail);

            const rich = new AIRich(ctx.core)
                .setTitle(`${config.bot.shortName || config.bot.name} — Services`)
                .addText(menuText)
                .addTip(`_${config.bot.name} — Huduma zote 7 kwa ubora_`)
                .addSource([
                    {
                        icon: botPP,
                        url: `https://wa.me/${config.owner.id}`,
                        title: config.bot.name,
                        subtitle: 'MACDESIGNER DIGITAL SERVICE'
                    }
                ])
                .addSuggest([
                    `${config.system.prefix}appointment`,
                    `${config.system.prefix}senddoc`,
                    `${config.system.prefix}menu`
                ])
                .setFooter(config.msg?.footer || config.bot.name);

            await rich.send(senderJid, { quoted: ctx._msg });

        } catch (error) {
            logger.error(`services error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};
