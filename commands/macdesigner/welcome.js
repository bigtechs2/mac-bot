/**
 * WELCOME — Greeting flow kwa mteja mpya
 *
 * Inafanya:
 * 1. Save mteja kwenye CRM (contact book)
 * 2. Tuma vCard (mteja abonyeze "Save Contact")
 * 3. Tuma ujumbe wa karibu + menu ya huduma zote
 *
 * Triggered by: messageHandler wakati isGreeting() = true
 */

const { saveCustomer, customerExists } = require('../../lib/crm');
const logger = require('../../lib/logger');

module.exports = {
    name: "welcome",
    aliases: ["hi", "hello", "start", "habari", "mambo"],
    category: "macdesigner",
    permissions: { coin: 0 },

    code: async (ctx) => {
        try {
            const senderJid = ctx._msg.key.remoteJid;
            const senderNumber = senderJid.split('@')[0].replace(/\D/g, '');
            const senderName = ctx._msg.pushName || 'Customer';

            logger.info(`Welcome flow: ${senderNumber} (${senderName})`);

            // ── 1. Save to CRM (fail-silent — hai-block flow) ──
            if (config.crm?.enabled) {
                try {
                    const exists = await customerExists(senderNumber).catch(() => false);

                    if (!exists) {
                        await saveCustomer({
                            phone: senderNumber,
                            name: senderName,
                            jid: senderJid
                        });
                        logger.info(`CRM saved: ${senderNumber}`);
                    }
                } catch (err) {
                    // Fail-silent — CRM down, bot inaendelea
                    logger.warn(`CRM save failed: ${err.message}`);
                }
            }

            // ── 2. Send vCard (mteja abonyeze Save Contact) ──
            if (config.features?.vCardOnFirstContact) {
                try {
                    const ownerId = String(config.owner.id).replace(/\D/g, '');
                    const vcard =
                        `BEGIN:VCARD\n` +
                        `VERSION:3.0\n` +
                        `FN:${config.bot.name}\n` +
                        `ORG:${config.bot.name}\n` +
                        `TITLE:${config.bot.description || 'Digital Services'}\n` +
                        `TEL;type=CELL;type=VOICE;waid=${ownerId}:+${ownerId}\n` +
                        `EMAIL;type=WORK:${config.owner.email || ''}\n` +
                        `END:VCARD`;

                    await ctx.core.sendMessage(
                        senderJid,
                        {
                            contacts: {
                                displayName: config.bot.shortName || config.bot.name,
                                contacts: [{ vcard }]
                            }
                        },
                        { quoted: ctx._msg }
                    );
                } catch (err) {
                    logger.warn(`vCard send failed: ${err.message}`);
                }
            }

            // ── 3. Build service menu kutoka config ──
            const services = config.services || [];
            const serviceLines = services
                .map(s => `*${s.number}.* ${s.name}\n   ${s.description}`)
                .join('\n\n');

            const welcomeText =
                `Asante kwa kuwasiliana nasi, *${senderName}*!\n\n` +
                `Tafadhali *save contact* juu ili uweze kutupata kila wakati.\n\n` +
                `*${config.bot.name}* inakusaidia na:\n\n` +
                `${serviceLines}\n\n` +
                `━━━━━━━━━━━━━━━\n` +
                `Reply with a number (1-7) or tell me what you need.`;

            // ── 4. Send rich message ──
            const botPP = await ctx.core
                .profilePictureUrl(ctx.core.user.id.replace(/:\d+@/, '@'), 'image')
                .catch(() => config.bot.thumbnail);

            const rich = new AIRich(ctx.core)
                .setTitle(`Karibu ${config.bot.shortName || config.bot.name}`)
                .addText(welcomeText)
                .addTip(`_${config.bot.name} — Your digital services partner_`)
                .addSource([
                    {
                        icon: botPP,
                        url: `https://wa.me/${config.owner.id}`,
                        title: config.bot.name,
                        subtitle: 'MACDESIGNER DIGITAL SERVICE'
                    }
                ])
                .addSuggest([
                    `${config.system.prefix}services`,
                    `${config.system.prefix}appointment`,
                    `${config.system.prefix}menu`
                ])
                .setFooter(config.msg?.footer || config.bot.name);

            await rich.send(senderJid, { quoted: ctx._msg });

            logger.info(`Welcome sent to ${senderNumber}`);

        } catch (error) {
            logger.error(`welcome error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};
