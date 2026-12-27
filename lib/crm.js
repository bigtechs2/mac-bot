const axios = require('axios');
const config = require('../config/config.json');

/**
 * Save customer to CRM (contact book)
 * Returns { ok: true/false, saved: 'crm' | 'google' | 'local' | null, error? }
 */
async function saveCustomer({ phone, name, jid }) {
    const result = {
        ok: false,
        saved: null,
        error: null
    };

    if (!config.crm?.enabled) {
        result.error = 'CRM disabled kwenye config';
        return result;
    }

    // Normalize phone (no +, no @s.whatsapp.net)
    const cleanPhone = String(phone || jid || '')
        .replace('@s.whatsapp.net', '')
        .replace(/^\+/, '')
        .replace(/\D/g, '');

    if (!cleanPhone) {
        result.error = 'Phone number haipo';
        return result;
    }

    // 1. Jaribu custom CRM API (kama imeconfigured)
    if (process.env.CRM_URL && process.env.CRM_TOKEN) {
        try {
            await axios.post(
                `${process.env.CRM_URL}/contacts/add`,
                {
                    phone: cleanPhone,
                    name: name || 'Customer',
                    source: config.crm.source || 'whatsapp-bot',
                    tags: config.crm.tags || ['whatsapp-bot'],
                    whatsapp_jid: jid
                },
                {
                    headers: {
                        Authorization: `Bearer ${process.env.CRM_TOKEN}`,
                        'Content-Type': 'application/json'
                    },
                    timeout: 10000
                }
            );
            console.log(`[CRM] saved ${cleanPhone} → custom CRM`);
            result.ok = true;
            result.saved = 'crm';
            return result;
        } catch (err) {
            console.log('[CRM] custom API failed:', err.message);
            result.error = err.message;
        }
    }

    // 2. Jaribu Google People API (kama imeconfigured)
    if (process.env.GOOGLE_REFRESH_TOKEN && process.env.GOOGLE_CLIENT_ID) {
        try {
            const { google } = require('googleapis');
            const oauth2Client = new google.auth.OAuth2(
                process.env.GOOGLE_CLIENT_ID,
                process.env.GOOGLE_CLIENT_SECRET,
                process.env.GOOGLE_REDIRECT_URI
            );
            oauth2Client.setCredentials({
                refresh_token: process.env.GOOGLE_REFRESH_TOKEN
            });

            const people = google.people({ version: 'v1', auth: oauth2Client });

            await people.people.createContact({
                requestBody: {
                    names: [{ givenName: name || 'Customer' }],
                    phoneNumbers: [{ value: `+${cleanPhone}`, type: 'mobile' }],
                    biographies: [
                        {
                            value: `Saved by MACDESIGNER bot · ${new Date().toISOString()}`,
                            contentType: 'TEXT_PLAIN'
                        }
                    ]
                }
            });

            console.log(`[CRM] saved ${cleanPhone} → Google People`);
            result.ok = true;
            result.saved = 'google';
            return result;
        } catch (err) {
            console.log('[CRM] Google People API failed:', err.message);
            result.error = err.message;
        }
    }

    // 3. Fallback: log tu (hakuna CRM configured)
    console.log(
        `[CRM] (no CRM configured) customer: ${cleanPhone} — ${name || 'Customer'}`
    );
    result.saved = 'local';
    result.ok = true;
    return result;
}

/**
 * Check if customer exists in CRM (optional — kwa kuepuka duplicates)
 */
async function customerExists(phone) {
    if (!process.env.CRM_URL || !process.env.CRM_TOKEN) return false;

    const cleanPhone = String(phone || '')
        .replace('@s.whatsapp.net', '')
        .replace(/^\+/, '')
        .replace(/\D/g, '');

    try {
        const res = await axios.get(
            `${process.env.CRM_URL}/contacts/search`,
            {
                params: { phone: cleanPhone },
                headers: { Authorization: `Bearer ${process.env.CRM_TOKEN}` },
                timeout: 8000
            }
        );
        return Boolean(res.data?.contact || res.data?.exists);
    } catch {
        return false;
    }
}

module.exports = { saveCustomer, customerExists };
