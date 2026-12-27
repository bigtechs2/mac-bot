/**
 * SENDEMAIL — Send email via Gmail (OAuth2)
 *
 * Usage:
 *   .sendemail <to> | <subject> | <body>
 *   Reply kwa document + .sendemail <to> | <subject> | <body>  (with attachment)
 *
 * Inatuma email kutoka MACDESIGNER Gmail account.
 */

const nodemailer = require('nodemailer');
const { getOAuth2Client, isGoogleConfigured } = require('../../lib/google');
const logger = require('../../lib/logger');

const MAX_ATTACHMENT_MB = 25; // Gmail limit

module.exports = {
    name: "sendemail",
    aliases: ["email", "gmail"],
    category: "macdesigner",
    permissions: { coin: 5 },

    code: async (ctx) => {
        try {
            const senderJid = ctx._msg.key.remoteJid;
            const senderNumber = senderJid.split('@')[0].replace(/\D/g, '');
            const senderName = ctx._msg.pushName || 'Customer';
            const args = ctx.args.join(' ').trim();

            // ── Feature check ──
            if (config.features?.gmail === false) {
                return await ctx.reply(tools.msg.info('Gmail imezimwa kwa sasa.'));
            }

            // ── Google check ──
            if (!isGoogleConfigured()) {
                return await ctx.reply(tools.msg.info('Google haija-configured.'));
            }

            // ── GMAIL_USER check ──
            if (!process.env.GMAIL_USER) {
                return await ctx.reply(tools.msg.info('GMAIL_USER haipo kwenye .env.'));
            }

            // ── No args → usage ──
            if (!args) {
                return await ctx.reply(
                    tools.msg.info(
                        `*Send Email*\n\n` +
                        `*Usage:*\n` +
                        `${ctx.used.prefix}${ctx.used.command} <to> | <subject> | <body>\n\n` +
                        `*Examples:*\n` +
                        `${ctx.used.prefix}${ctx.used.command} client@gmail.com | My CV | Tafadhali pokea CV yangu.\n` +
                        `${ctx.used.prefix}${ctx.used.command} info@company.com | Job Application | Dear Sir/Madam...\n\n` +
                        `*With attachment:*\n` +
                        `Reply kwa document + ${ctx.used.prefix}${ctx.used.command} <to> | <subject> | <body>`
                    )
                );
            }

            // ── Parse args ──
            const parts = args.split('|').map(s => s.trim());
            if (parts.length < 2) {
                return await ctx.reply(
                    tools.msg.info('Format: to | subject | body\nMfano: client@gmail.com | Hello | Habari')
                );
            }

            const to = parts[0];
            const subject = parts[1] || `Message from ${config.bot.shortName}`;
            const body = parts.slice(2).join(' | ').trim() || subject;

            // ── Validate email ──
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(to)) {
                return await ctx.reply(tools.msg.info(`Email "${to}" si sahihi.`));
            }

            // ── Length checks ──
            if (subject.length > 200) {
                return await ctx.reply(tools.msg.info('Subject ni ndefu sana (max 200 chars).'));
            }
            if (body.length > 10000) {
                return await ctx.reply(tools.msg.info('Body ni ndefu sana (max 10,000 chars).'));
            }

            // ── Check for attachment (quoted media) ──
            let attachment = null;
            const quoted = ctx._msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;

            if (quoted?.documentMessage) {
                const doc = quoted.documentMessage;
                const fileSize = doc.fileLength || 0;

                if (fileSize > MAX_ATTACHMENT_MB * 1024 * 1024) {
                    return await ctx.reply(
                        tools.msg.info(
                            `File ni kubwa (${formatBytes(fileSize)}). Gmail limit ni ${MAX_ATTACHMENT_MB}MB.`
                        )
                    );
                }

                try {
                    const buffer = await ctx.core.downloadMediaMessage(
                        { message: quoted, key: ctx._msg.key },
                        'buffer'
                    );

                    attachment = {
                        filename: doc.fileName || `attachment_${Date.now()}`,
                        content: buffer,
                        contentType: doc.mimetype || 'application/octet-stream'
                    };

                    logger.info(`Attachment: ${attachment.filename} (${formatBytes(buffer.length)})`);
                } catch (err) {
                    return await ctx.reply(
                        tools.msg.info(`Download attachment imefail: ${err.message}`)
                    );
                }
            }

            // ── Send processing ──
            await ctx.reply(
                tools.msg.info(
                    `Ina-tuma email kwa ${to}...` +
                    (attachment ? `\n(na attachment: ${attachment.filename})` : '')
                )
            );

            // ── Get access token ──
            const oauth2Client = getOAuth2Client();
            const { token: accessToken } = await oauth2Client.getAccessToken();

            if (!accessToken) {
                return await ctx.reply(tools.msg.info('Imeshindikana kupata access token.'));
            }

            // ── Transporter ──
            const transporter = nodemailer.createTransport({
                service: 'gmail',
                auth: {
                    type: 'OAuth2',
                    user: process.env.GMAIL_USER,
                    clientId: process.env.GOOGLE_CLIENT_ID,
                    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
                    refreshToken: process.env.GOOGLE_REFRESH_TOKEN,
                    accessToken
                }
            });

            // ── Build final body (with signature) ──
            const finalBody =
                `${body}\n\n` +
                `---\n` +
                `Sent via ${config.bot.name}\n` +
                `Requested by: ${senderName} (+${senderNumber})\n` +
                `Date: ${new Date().toISOString()}`;

            // ── Mail options ──
            const mailOptions = {
                from: `"${config.bot.name}" <${process.env.GMAIL_USER}>`,
                to,
                subject,
                text: finalBody
            };

            if (attachment) {
                mailOptions.attachments = [attachment];
            }

            // ── Send ──
            logger.info(`Sending email: ${senderNumber} → ${to} | "${subject}"`);
            const info = await transporter.sendMail(mailOptions);

            logger.info(`Email sent: ${info.messageId}`);

            // ── Confirmation ──
            const botPP = await ctx.core
                .profilePictureUrl(ctx.core.user.id.replace(/:\d+@/, '@'), 'image')
                .catch(() => config.bot.thumbnail);

            const rich = new AIRich(ctx.core)
                .setTitle(`✅ Email Sent`)
                .addText(
                    `*To:* ${to}\n` +
                    `*Subject:* ${subject}\n` +
                    (attachment ? `*Attachment:* ${attachment.filename}\n` : '') +
                    `*From:* ${process.env.GMAIL_USER}\n` +
                    (info.accepted?.length ? `*Status:* Delivered\n` : '') +
                    `*Message ID:* ${info.messageId}`
                )
                .addTip(`_Email imetumwa kutoka ${config.bot.name}_`)
                .addSource([
                    {
                        icon: botPP,
                        url: `mailto:${to}`,
                        title: subject,
                        subtitle: `To: ${to}`
                    }
                ])
                .addSuggest([
                    `${config.system.prefix}senddoc`,
                    `${config.system.prefix}services`
                ])
                .setFooter(config.msg?.footer || config.bot.name);

            await rich.send(senderJid, { quoted: ctx._msg });

        } catch (error) {
            // ── Specific Gmail/Google errors ──
            if (error.message?.includes('invalid_grant')) {
                return await ctx.reply(
                    tools.msg.info('Google auth ime-expire. Wasiliana na admin.')
                );
            }
            if (error.message?.includes('invalid_client')) {
                return await ctx.reply(
                    tools.msg.info('Google credentials si sahihi. Wasiliana na admin.')
                );
            }
            if (error.code === 'EAUTH') {
                return await ctx.reply(
                    tools.msg.info('Gmail authentication imefail. Wasiliana na admin.')
                );
            }
            if (error.responseCode === 550 || error.responseCode === 553) {
                return await ctx.reply(
                    tools.msg.info('Recipient email haipatikani. Angalia address.')
                );
            }
            if (error.responseCode === 421 || error.responseCode === 450) {
                return await ctx.reply(
                    tools.msg.info('Gmail ime-block temporari. Jaribu tena baadaye.')
                );
            }
            if (error.code === 429 || error.status === 429) {
                return await ctx.reply(
                    tools.msg.info('Requests nyingi. Subiri kidogo.')
                );
            }

            logger.error(`sendemail error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════

function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (bytes >= 1024 && i < units.length - 1) {
        bytes /= 1024;
        i++;
    }
    return `${bytes.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}
