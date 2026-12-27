/**
 * SENDDOC — Save document to Google Drive
 *
 * Usage:
 *   Reply kwa document/photo na: .senddoc
 *   Reply kwa document/photo na: .senddoc CVs (folder name)
 *   Reply kwa document/photo na: .senddoc CVs/2025
 *
 * Ina-upload file kwenye MACDESIGNER Google Drive folder.
 */

const { Readable } = require('stream');
const { getDrive, isGoogleConfigured } = require('../../lib/google');
const logger = require('../../lib/logger');

module.exports = {
    name: "senddoc",
    aliases: ["drive", "savefile", "upload"],
    category: "macdesigner",
    permissions: { coin: 5 },

    code: async (ctx) => {
        try {
            const senderJid = ctx._msg.key.remoteJid;
            const senderNumber = senderJid.split('@')[0].replace(/\D/g, '');
            const senderName = ctx._msg.pushName || 'Customer';
            const args = ctx.args.join(' ').trim();

            // ── Check feature enabled ──
            if (config.features?.googleDrive === false) {
                return await ctx.reply(
                    tools.msg.info('Drive upload imezimwa kwa sasa. Wasiliana na admin.')
                );
            }

            // ── Check Google configured ──
            if (!isGoogleConfigured()) {
                return await ctx.reply(
                    tools.msg.info('Google haija-configured. Wasiliana na admin.')
                );
            }

            // ── Get quoted message (media) ──
            const quoted = ctx._msg.message?.extendedTextMessage?.contextInfo?.quotedMessage;
            if (!quoted) {
                return await ctx.reply(
                    tools.msg.info(
                        `*Save to Google Drive*\n\n` +
                        `*Usage:*\n` +
                        `Reply kwa document/photo na *${ctx.used.prefix}${ctx.used.command}* [folder]\n\n` +
                        `*Examples:*\n` +
                        `• Reply + ${ctx.used.prefix}${ctx.used.command} — save kwenye folder ya default\n` +
                        `• Reply + ${ctx.used.prefix}${ctx.used.command} CVs — save kwenye folder "CVs"\n` +
                        `• Reply + ${ctx.used.prefix}${ctx.used.command} CVs/2025 — nested folder\n\n` +
                        `*Supported:* documents (PDF, DOCX), images`
                    )
                );
            }

            // ── Detect media type ──
            const mediaInfo = detectMedia(quoted);
            if (!mediaInfo) {
                return await ctx.reply(
                    tools.msg.info('Media haijaonekana. Reply kwa document/photo peke yake.')
                );
            }

            // ── Folder path (default: "MACDESIGNER Uploads") ──
            const folderPath = args || 'MACDESIGNER Uploads';
            const pathParts = folderPath.split('/').map(s => s.trim()).filter(Boolean);

            if (!pathParts.length) {
                return await ctx.reply(tools.msg.info('Folder name si sahihi.'));
            }

            // ── Send "processing" message ──
            await ctx.reply(
                tools.msg.info(`Ina-upload kwenye folder "${pathParts.join('/')}"...`)
            );

            // ── Download media from WhatsApp ──
            logger.info(`Downloading media from ${senderNumber}`);
            const stream = await ctx.core.downloadMediaMessage(
                {
                    message: quoted,
                    key: ctx._msg.key
                },
                'stream'
            );

            // ── Get or create folder hierarchy ──
            const drive = getDrive();
            const folderId = await ensureFolderPath(drive, pathParts);

            // ── Build filename ──
            const fileName = buildFileName({
                originalName: mediaInfo.fileName,
                senderNumber,
                senderName,
                mimeType: mediaInfo.mimeType
            });

            // ── Upload ──
            logger.info(`Uploading to Drive: ${fileName}`);
            const uploaded = await drive.files.create({
                requestBody: {
                    name: fileName,
                    parents: [folderId],
                    description:
                        `Uploaded via WhatsApp\n` +
                        `Customer: ${senderName}\n` +
                        `Number: +${senderNumber}\n` +
                        `Date: ${new Date().toISOString()}`
                },
                media: {
                    mimeType: mediaInfo.mimeType,
                    body: stream
                },
                fields: 'id, name, webViewLink, size, mimeType'
            });

            const fileId = uploaded.data.id;
            const fileLink = uploaded.data.webViewLink ||
                `https://drive.google.com/file/d/${fileId}/view`;
            const fileSize = formatBytes(Number(uploaded.data.size) || 0);

            logger.info(`Uploaded: ${fileId} (${fileSize})`);

            // ── Send confirmation ──
            const botPP = await ctx.core
                .profilePictureUrl(ctx.core.user.id.replace(/:\d+@/, '@'), 'image')
                .catch(() => config.bot.thumbnail);

            const rich = new AIRich(ctx.core)
                .setTitle(`✅ Uploaded to Drive`)
                .addText(
                    `*File:* ${uploaded.data.name}\n` +
                    `*Type:* ${uploaded.data.mimeType}\n` +
                    `*Size:* ${fileSize}\n` +
                    `*Folder:* ${pathParts.join('/')}\n` +
                    `*Customer:* ${senderName}\n\n` +
                    `*Link:*\n${fileLink}`
                )
                .addTip(`_File ID: ${fileId}_`)
                .addSource([
                    {
                        icon: botPP,
                        url: fileLink,
                        title: 'Open in Drive',
                        subtitle: uploaded.data.name
                    }
                ])
                .addSuggest([
                    `${config.system.prefix}sendemail`,
                    `${config.system.prefix}services`
                ])
                .setFooter(config.msg?.footer || config.bot.name);

            await rich.send(senderJid, { quoted: ctx._msg });

        } catch (error) {
            // ── Specific Google errors ──
            if (error.message?.includes('invalid_grant')) {
                return await ctx.reply(
                    tools.msg.info('Google auth ime-expire. Wasiliana na admin.')
                );
            }
            if (error.message?.includes('insufficientPermissions')) {
                return await ctx.reply(
                    tools.msg.info('Bot haina ruhusa kwa Drive. Wasiliana na admin.')
                );
            }
            if (error.message?.includes('storageQuotaExceeded')) {
                return await ctx.reply(
                    tools.msg.info('Drive imejaa. Wasiliana na admin.')
                );
            }
            if (error.code === 429 || error.status === 429) {
                return await ctx.reply(
                    tools.msg.info('Requests nyingi. Subiri kidogo.')
                );
            }

            logger.error(`senddoc error: ${error.message}`, { stack: error.stack });
            await tools.cmd.handleError(ctx, error, true);
        }
    }
};

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════

/**
 * Detect media type from quoted message
 * Returns { type, mimeType, fileName, caption } or null
 */
function detectMedia(msg) {
    if (!msg) return null;

    if (msg.documentMessage) {
        return {
            type: 'document',
            mimeType: msg.documentMessage.mimetype || 'application/octet-stream',
            fileName: msg.documentMessage.fileName || null,
            caption: msg.documentMessage.caption || ''
        };
    }

    if (msg.imageMessage) {
        return {
            type: 'image',
            mimeType: msg.imageMessage.mimetype || 'image/jpeg',
            fileName: null,
            caption: msg.imageMessage.caption || ''
        };
    }

    if (msg.videoMessage) {
        return {
            type: 'video',
            mimeType: msg.videoMessage.mimetype || 'video/mp4',
            fileName: null,
            caption: msg.videoMessage.caption || ''
        };
    }

    if (msg.audioMessage) {
        return {
            type: 'audio',
            mimeType: msg.audioMessage.mimetype || 'audio/mp4',
            fileName: null,
            caption: ''
        };
    }

    return null;
}

/**
 * Ensure folder hierarchy exists in Drive
 * "CVs/2025" → create CVs (root), then 2025 (inside CVs)
 * Returns folder ID of the last folder
 */
async function ensureFolderPath(drive, pathParts) {
    let parentId = 'root';

    for (const folderName of pathParts) {
        // Search for folder with this name inside parent
        const query =
            `name='${escapeQuery(folderName)}' ` +
            `and mimeType='application/vnd.google-apps.folder' ` +
            `and '${parentId}' in parents ` +
            `and trashed=false`;

        const existing = await drive.files.list({
            q: query,
            fields: 'files(id, name)',
            spaces: 'drive'
        });

        if (existing.data.files?.length > 0) {
            parentId = existing.data.files[0].id;
        } else {
            // Create folder
            const created = await drive.files.create({
                requestBody: {
                    name: folderName,
                    mimeType: 'application/vnd.google-apps.folder',
                    parents: [parentId]
                },
                fields: 'id'
            });
            parentId = created.data.id;
        }
    }

    return parentId;
}

/**
 * Escape single quotes for Drive query
 */
function escapeQuery(str) {
    return String(str).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Build file name
 * "cv.pdf" + sender → "cv_255712345678_1733051400000.pdf"
 */
function buildFileName({ originalName, senderNumber, senderName, mimeType }) {
    const ext = extFromMime(mimeType) || extFromName(originalName) || 'bin';
    const safeSender = senderNumber.slice(-4); // last 4 digits
    const timestamp = Date.now();

    if (originalName) {
        // Sanitize original name
        const clean = originalName
            .replace(/[^\w.\-]/g, '_')
            .replace(/_+/g, '_')
            .slice(0, 50);

        // Insert sender + timestamp before extension
        const lastDot = clean.lastIndexOf('.');
        if (lastDot > 0) {
            const base = clean.slice(0, lastDot);
            const existingExt = clean.slice(lastDot + 1);
            return `${base}_${safeSender}_${timestamp}.${existingExt}`;
        }
        return `${clean}_${safeSender}_${timestamp}.${ext}`;
    }

    return `wa_${safeSender}_${timestamp}.${ext}`;
}

function extFromMime(mime) {
    const map = {
        'application/pdf': 'pdf',
        'application/msword': 'doc',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
        'application/vnd.ms-excel': 'xls',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
        'application/vnd.ms-powerpoint': 'ppt',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
        'video/mp4': 'mp4',
        'audio/mp4': 'm4a',
        'audio/mpeg': 'mp3',
        'text/plain': 'txt',
        'application/zip': 'zip'
    };
    return map[mime] || null;
}

function extFromName(name) {
    if (!name) return null;
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1) : null;
}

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
