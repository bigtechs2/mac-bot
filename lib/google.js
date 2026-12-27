const { google } = require('googleapis');

let cachedClient = null;

/**
 * Build an authenticated OAuth2 client from .env credentials.
 * Caches the client so we don't rebuild it on every call.
 */
function getOAuth2Client() {
    if (cachedClient) return cachedClient;

    const {
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        GOOGLE_REDIRECT_URI,
        GOOGLE_REFRESH_TOKEN
    } = process.env;

    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
        throw new Error(
            'Google credentials hazipo. Weka GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN kwenye .env'
        );
    }

    const client = new google.auth.OAuth2(
        GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET,
        GOOGLE_REDIRECT_URI || 'http://localhost:3000/oauth2callback'
    );

    client.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });

    // Auto-refresh access token when it expires
    client.on('tokens', (tokens) => {
        if (tokens.refresh_token) {
            console.log('[Google] refresh_token updated (weka mpya kwenye .env kama inahitajika)');
        }
    });

    cachedClient = client;
    return client;
}

/**
 * Calendar API client
 */
function getCalendar() {
    return google.calendar({ version: 'v3', auth: getOAuth2Client() });
}

/**
 * Drive API client
 */
function getDrive() {
    return google.drive({ version: 'v3', auth: getOAuth2Client() });
}

/**
 * Gmail API client
 */
function getGmail() {
    return google.gmail({ version: 'v1', auth: getOAuth2Client() });
}

/**
 * People API client (Google Contacts — used by CRM mirror)
 */
function getPeople() {
    return google.people({ version: 'v1', auth: getOAuth2Client() });
}

/**
 * Check if Google is configured (all required env vars present)
 */
function isGoogleConfigured() {
    return Boolean(
        process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        process.env.GOOGLE_REFRESH_TOKEN
    );
}

/**
 * Verify the refresh token is still valid.
 * Returns { ok, email?, error? }
 */
async function verifyGoogleAuth() {
    if (!isGoogleConfigured()) {
        return { ok: false, error: 'Google credentials hazipo' };
    }

    try {
        const client = getOAuth2Client();
        const { token } = await client.getAccessToken();

        if (!token) {
            return { ok: false, error: 'Imeshindikana kupata access token' };
        }

        // Get the account email to confirm identity
        const oauth2 = google.oauth2({ version: 'v2', auth: client });
        const { data } = await oauth2.userinfo.get();

        return { ok: true, email: data.email };
    } catch (err) {
        return { ok: false, error: err.message };
    }
}

module.exports = {
    getOAuth2Client,
    getCalendar,
    getDrive,
    getGmail,
    getPeople,
    isGoogleConfigured,
    verifyGoogleAuth
};
