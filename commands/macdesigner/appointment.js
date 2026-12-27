/**
 * APPOINTMENT — Google Calendar booking
 *
 * Usage:
 *   .appointment <title> | <YYYY-MM-DD> <HH:MM>
 *   .appointment HESLB Consultation | 2025-12-01 10:30
 *
 * Ina-book 30-min event kwenye MACDESIGNER Google Calendar.
 */

const { getCalendar, isGoogleConfigured } = require('../../lib/google');
const logger = require('../../lib/logger');

module.exports = {
    name: "appointment",
    aliases: ["book", "miadi", "booking"],
    category: "macdesigner",
    permissions: { coin: 3 },

    code: async (ctx) => {
        try {
            const senderJid = ctx._msg.key.remoteJid;
            const senderNumber = senderJid.split('@')[0];
            const senderName = ctx._msg.pushName || 'Customer';
            const args = ctx.args.join(' ').trim();

            // ── Check feature enabled ──
            if (config.features?.googleCalendar === false) {
                return await ctx.reply(
                    tools.msg.info('Booking imezimwa kwa sasa. Wasiliana na admin.')
                );
            }

            // ── Check Google configured ──
            if (!isGoogleConfigured()) {
                return await ctx.reply(
                    tools.msg.info('Google haija-configured. Wasiliana na admin.')
                );
            }

            // ── No args → usage ──
            if (!args) {
                return await ctx.reply(
                    tools.msg.info(
                        `*Book Appointment*\n\n` +
                        `*Usage:*\n` +
                        `${ctx.used.prefix}${ctx.used.command} <title> | <YYYY-MM-DD> <HH:MM>\n\n` +
                        `*Examples:*\n` +
                        `${ctx.used.prefix}${ctx.used.command} HESLB Consultation | 2025-12-01 10:30\n` +
                        `${ctx.used.prefix}${ctx.used.command} CV Review | 2025-12-02 14:00\n\n` +
                        `*Notes:*\n` +
                        `• Time ni EAT (Dar es Salaam)\n` +
                        `• Duration: 30 minutes\n` +
                        `• Uta-book kwenye MACDESIGNER calendar`
                    )
                );
            }

            // ── Parse args: "title | date time" ──
            const parts = args.split('|').map(s => s.trim());
            if (parts.length < 2) {
                return await ctx.reply(
                    tools.msg.info('Format: title | YYYY-MM-DD HH:MM\nMfano: CV Review | 2025-12-01 10:30')
                );
            }

            const [title, dateTimeStr] = parts;
            if (!title || !dateTimeStr) {
                return await ctx.reply(tools.msg.info('Title na date/time zinahitajika.'));
            }

            // ── Parse date + time ──
            const match = dateTimeStr.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})$/);
            if (!match) {
                return await ctx.reply(
                    tools.msg.info('Date format si sahihi. Tumia: YYYY-MM-DD HH:MM\nMfano: 2025-12-01 10:30')
                );
            }

            const [, year, month, day, hour, minute] = match;
            const startDate = new Date(
                Number(year),
                Number(month) - 1,
                Number(day),
                Number(hour),
                Number(minute),
                0
            );

            if (isNaN(startDate.getTime())) {
                return await ctx.reply(tools.msg.info('Date/time si sahihi.'));
            }

            // ── Check ipo future ──
            if (startDate.getTime() < Date.now()) {
                return await ctx.reply(
                    tools.msg.info('Muda umepita. Tafadhali chagua tarehe ya baadaye.')
                );
            }

            // ── Check ni reasonable (max 90 days mbele) ──
            const daysAhead = (startDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
            if (daysAhead > 90) {
                return await ctx.reply(
                    tools.msg.info('Unaweza ku-book hadi siku 90 mbele tu.')
                );
            }

            // ── Build ISO strings (EAT timezone) ──
            const timezone = config.system?.timezone || 'Africa/Dar_es_Salaam';
            const endDate = new Date(startDate.getTime() + 30 * 60 * 1000);

            const startISO = formatLocalISO(startDate);
            const endISO = formatLocalISO(endDate);

            // ── Send "processing" message ──
            await ctx.reply(
                tools.msg.info(
                    `Ina-book "${title}" kwenye ${year}-${month}-${day} saa ${hour}:${minute}...`
                )
            );

            // ── Create event ──
            logger.info(`Appointment booking: ${senderNumber} - "${title}" on ${dateTimeStr}`);

            const calendar = getCalendar();
            const event = await calendar.events.insert({
                calendarId: 'primary',
                requestBody: {
                    summary: `[MACDESIGNER] ${title}`,
                    description:
                        `Booked via WhatsApp\n` +
                        `Customer: ${senderName}\n` +
                        `Number: +${senderNumber}\n` +
                        `JID: ${senderJid}\n\n` +
                        `Appointment booked through MACDESIGNER bot.`,
                    start: {
                        dateTime: startISO,
                        timeZone: timezone
                    },
                    end: {
                        dateTime: endISO,
                        timeZone: timezone
                    },
                    reminders: {
                        useDefault: false,
                        overrides: [
                            { method: 'popup', minutes: 30 },
                            { method: 'popup', minutes: 10 },
                            { method: 'email', minutes: 60 }
                        ]
                    }
                }
            });

            const eventLink = event.data.htmlLink;
            const eventId = event.data.id;

            logger.info(`Appointment booked: ${eventId} - ${eventLink}`);

            // ── Send confirmation ──
            const botPP = await ctx.core
                .profilePictureUrl(ctx.core.user.id.replace(/:\d+@/, '@'), 'image')
                .catch(() => config.bot.thumbnail);

            const rich = new AIRich(ctx.core)
                .setTitle(`✅ Appointment Booked`)
                .addText(
                    `*Title:* ${title}\n` +
                    `*Date:* ${year}-${month}-${day}\n` +
                    `*Time:* ${hour}:${minute} (EAT)\n` +
                    `*Duration:* 30 minutes\n` +
                    `*Customer:* ${senderName}\n\n` +
                    `Tutawasiliana nawe kwa maelezo zaidi.\n\n` +
                    `*Calendar link:*\n${eventLink}`
                )
                .addTip(`_Reminder itatumwa 30 dakika kabla_`)
                .addSource([
                    {
                        icon: botPP,
                        url: eventLink,
                        title: 'View on Calendar',
                        subtitle: `${year}-${month}-${day} ${hour}:${minute}`
                    }
                ])
                .addSuggest([
                    `${config.system.prefix}services`,
                    `${config.system.prefix}appointment`
                ])
                .setFooter(config.msg?.footer || config.bot.name);

            await rich.send(senderJid, { quoted: ctx._msg });

        } catch (error) {
            // ── Specific Google errors ──
            if (error.message?.includes('invalid_grant')) {
                return await ctx.reply(
                    tools.msg.info('Google auth ime-expire. Wasiliana na admin ku-renew.')
                );
            }
            if (error.message?.includes('insufficientPermissions')) {
                return await ctx.reply(
                    tools.msg.info('Bot haina ruhusa kwa Calendar. Wasiliana na admin.')
                );
            }
            if (error.code === 429 || error.status === 429) {
                return await ctx.reply(
                    tools.msg.info('Requests nyingi. Subiri kidogo.')
                );
            }

            logger.error(`appointment error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};

/**
 * Format date as ISO 8601 without timezone suffix (Google Calendar ina-handle timezone yenyewe)
 * "2025-12-01T10:30:00"
 */
function formatLocalISO(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return (
        `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
        `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
    );
}
