const fs = require('fs');
const path = require('path');

const LOG_DIR = path.join(__dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'bot.log');

// Ensure logs folder ipo
if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
}

function timestamp() {
    return new Date().toISOString();
}

function write(level, message, meta) {
    const line = `[${timestamp()}] [${level}] ${message}${meta ? ' ' + JSON.stringify(meta) : ''}\n`;

    // Console
    if (level === 'ERROR') console.error(line.trim());
    else console.log(line.trim());

    // File (append)
    try {
        fs.appendFileSync(LOG_FILE, line);
    } catch (err) {
        console.error('[logger] write failed:', err.message);
    }
}

module.exports = {
    info:  (msg, meta) => write('INFO', msg, meta),
    warn:  (msg, meta) => write('WARN', msg, meta),
    error: (msg, meta) => write('ERROR', msg, meta),
    debug: (msg, meta) => {
        if (process.env.DEBUG === 'true') write('DEBUG', msg, meta);
    }
};
