/**
 * Seed DB with test data (OPTIONAL — for dev only)
 *
 * Usage:
 *   node scripts/seed.js
 *   node scripts/seed.js --clear   (delete all data first)
 */

require('dotenv').config();

const { connectDB, Message, Toggle } = require('../lib/db');

async function seed({ clear = false } = {}) {
    await connectDB();

    if (clear) {
        console.log('🗑️  Clearing old data...');
        await Message.deleteMany({});
        await Toggle.deleteMany({});
        console.log('✓ Cleared');
    }

    // ── Seed: Toggle (global = enabled by default) ──
    const existingGlobal = await Toggle.findOne({ key: 'global' });
    if (!existingGlobal) {
        await Toggle.create({
            key: 'global',
            enabled: true,
            updatedBy: 'seed',
            updatedAt: new Date()
        });
        console.log('✓ Toggle global created (enabled: true)');
    } else {
        console.log('• Toggle global ipo tayari — skip');
    }

    // ── Seed: Test chat history (last 3 turns) ──
    const testJid = '255700000000@s.whatsapp.net';

    const testMessages = [
        { jid: testJid, role: 'user',      content: 'Habari, nahitaji CV' },
        { jid: testJid, role: 'assistant', content: 'Karibu! CV ya kazi gani? Naomba maelezo yako.' },
        { jid: testJid, role: 'user',      content: 'Ya sales manager' },
        { jid: testJid, role: 'assistant', content: 'Sawa! Nitakuunganisha na team yetu kuhusu CV ya sales manager.' }
    ];

    const existing = await Message.find({ jid: testJid }).limit(1);
    if (!existing.length) {
        await Message.insertMany(testMessages);
        console.log(`✓ Inserted ${testMessages.length} test messages for ${testJid}`);
    } else {
        console.log('• Test history ipo tayari — skip');
    }

    // ── Stats ──
    const totalMessages = await Message.countDocuments();
    const totalToggles = await Toggle.countDocuments();

    console.log('\n📊 DB Stats:');
    console.log(`  Messages:  ${totalMessages}`);
    console.log(`  Toggles:   ${totalToggles}`);
    console.log('\n✅ Seed complete\n');

    process.exit(0);
}

// ── CLI arg parsing ──
const args = process.argv.slice(2);
const clear = args.includes('--clear') || args.includes('-c');

seed({ clear }).catch(err => {
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
});
