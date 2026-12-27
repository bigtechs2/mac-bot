const fs = require('fs');
const path = require('path');

// Global maps (zinaonekana kwenye messageHandler na commands zote)
const commands = new Map();   // name -> command object
const aliases = new Map();    // alias -> name (canonical)

// Command folder
const COMMANDS_DIR = path.join(__dirname, '..', 'commands');

/**
 * Recursively collect all .js files from a directory
 */
function walkDir(dir) {
    const files = [];

    if (!fs.existsSync(dir)) return files;

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);

        if (entry.isDirectory()) {
            files.push(...walkDir(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            files.push(fullPath);
        }
    }

    return files;
}

/**
 * Validate command module shape
 */
function isValidCommand(cmd) {
    return (
        cmd &&
        typeof cmd === 'object' &&
        typeof cmd.name === 'string' &&
        cmd.name.length > 0 &&
        typeof cmd.code === 'function'
    );
}

/**
 * Register a command in the maps
 */
function registerCommand(cmd, filePath) {
    if (!isValidCommand(cmd)) {
        console.log(`[loader] SKIP (invalid) ${path.basename(filePath)}`);
        return false;
    }

    if (commands.has(cmd.name)) {
        console.log(`[loader] SKIP (duplicate name) "${cmd.name}" in ${path.basename(filePath)}`);
        return false;
    }

    commands.set(cmd.name, cmd);

    if (Array.isArray(cmd.aliases)) {
        for (const alias of cmd.aliases) {
            if (typeof alias !== 'string' || !alias) continue;

            if (aliases.has(alias)) {
                console.log(`[loader] WARN alias "${alias}" already used — skipping on "${cmd.name}"`);
                continue;
            }

            aliases.set(alias, cmd.name);
        }
    }

    return true;
}

/**
 * Load all commands from commands/ directory
 * Returns { commands, aliases } (also sets globals)
 */
function loadCommands() {
    commands.clear();
    aliases.clear();

    const files = walkDir(COMMANDS_DIR);

    if (!files.length) {
        console.log('[loader] Hakuna commands zilizopatikana kwenye commands/');
        return { commands, aliases };
    }

    let loaded = 0;
    let skipped = 0;

    for (const file of files) {
        try {
            // require() — Node ina-cache, so reload inahitaji delete kama unataka hot-reload
            delete require.cache[require.resolve(file)];
            const cmd = require(file);

            if (registerCommand(cmd, file)) {
                loaded++;
                console.log(`[loader] OK ${cmd.name} (${path.relative(COMMANDS_DIR, file)})`);
            } else {
                skipped++;
            }
        } catch (err) {
            skipped++;
            console.log(`[loader] ERROR ${path.relative(COMMANDS_DIR, file)}: ${err.message}`);
        }
    }

    console.log(`[loader] ${loaded} commands loaded, ${skipped} skipped, ${aliases.size} aliases`);

    // Expose as globals (kama AIRich ilivyo)
    global.commands = commands;
    global.aliases = aliases;

    return { commands, aliases };
}

/**
 * Reload commands (for dev)
 */
function reloadCommands() {
    return loadCommands();
}

/**
 * Helper: get command by name or alias
 */
function getCommand(nameOrAlias) {
    if (!nameOrAlias) return null;
    const lower = String(nameOrAlias).toLowerCase();

    if (commands.has(lower)) return commands.get(lower);

    const canonical = aliases.get(lower);
    if (canonical && commands.has(canonical)) return commands.get(canonical);

    return null;
}

module.exports = {
    loadCommands,
    reloadCommands,
    getCommand,
    commands,
    aliases
};
