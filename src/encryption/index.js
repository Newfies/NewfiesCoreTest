// NewfiesCoreTest/src/encryption/index.js

const argon2 = require("argon2");
const crypto = require("crypto");

// Hash a password using Argon2id
async function hashPassword(password) {
    if (typeof password !== "string" || password.length === 0) {
        throw new Error("Password must be a non-empty string.");
    }

    return await argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1
    });
}

// Verify a password against an existing Argon2 hash
async function verifyPassword(password, hash) {
    if (typeof password !== "string" || typeof hash !== "string") {
        throw new Error("Password and hash must be strings.");
    }

    try {
        return await argon2.verify(hash, password);
    } catch {
        return false;
    }
}

// Generate a cryptographically secure random token
function generateToken(length = 32) {
    if (!Number.isInteger(length) || length < 1 || length > 1024) {
        throw new Error("Token length must be an integer between 1 and 1024.");
    }

    return crypto.randomBytes(length).toString("hex");
}

// Generate a random alphanumeric string
function generateRandomString(length = 32) {
    if (!Number.isInteger(length) || length < 1 || length > 1024) {
        throw new Error("String length must be an integer between 1 and 1024.");
    }

    const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const bytes = crypto.randomBytes(length);

    let result = "";

    for (let i = 0; i < length; i++) {
        result += characters[bytes[i] % characters.length];
    }

    return result;
}

// Compare two strings using a timing-safe comparison
function compareStrings(a, b) {
    if (typeof a !== "string" || typeof b !== "string") {
        throw new Error("Both values must be strings.");
    }

    const bufferA = Buffer.from(a);
    const bufferB = Buffer.from(b);

    if (bufferA.length !== bufferB.length) {
        return false;
    }

    return crypto.timingSafeEqual(bufferA, bufferB);
}

module.exports = {
    hashPassword,
    verifyPassword,
    generateToken,
    generateRandomString,
    compareStrings
};