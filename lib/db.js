const mongoose = require('mongoose');
const config = require('../config/config.json');

let connected = false;

/**
 * Connect to MongoDB (idempotent - safe to call many times)
 */
async function connectDB() {
    if (connected) return;

    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI haipo kwenye .env');
    }

    await mongoose.connect(process.env.MONGO_URI, {
        dbName: process.env.MONGO_DB || 'macdesigner'
    });

    connected = true;
    console.log('[MongoDB] connected');

    mongoose.connection.on('disconnected', () => {
        connected = false;
        console.log('[MongoDB] disconnected');
    });
}

/**
 * Message model - chat history (last N turns per user)
 * Auto-deletes after historyTTLHours (default 6h)
 */
const MessageSchema = new mongoose.Schema({
    jid:     { type: String, required: true, index: true },
    role:    { type: String, enum: ['user', 'assistant', 'system'], required: true },
    content: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
});

MessageSchema.index({ jid: 1, createdAt: -1 });

const ttlSeconds = (config.ai?.historyTTLHours || 6) * 60 * 60;
MessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: ttlSeconds });

const Message = mongoose.model('Message', MessageSchema);

/**
 * Toggle model - AI on/off state
 * key = 'global' OR the chat JID
 */
const ToggleSchema = new mongoose.Schema({
    key:       { type: String, unique: true, required: true },
    enabled:   { type: Boolean, default: true },
    updatedBy: { type: String, default: 'system' },
    updatedAt: { type: Date, default: Date.now }
});

const Toggle = mongoose.model('Toggle', ToggleSchema);

module.exports = { connectDB, Message, Toggle };
