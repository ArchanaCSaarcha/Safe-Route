const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SECRET_FILE = path.join(__dirname, "..", ".jwt-secret");
let cachedSecret = null;

function getJwtSecret() {
    if (process.env.JWT_SECRET) {
        return process.env.JWT_SECRET;
    }
    if (cachedSecret) {
        return cachedSecret;
    }
    try {
        const existing = fs.readFileSync(SECRET_FILE, "utf8").trim();
        if (existing.length >= 32) {
            cachedSecret = existing;
            return cachedSecret;
        }
    } catch {
        // Generate a persistent local development secret on first run
    }
    const generated = crypto.randomBytes(48).toString("hex");
    try {
        fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
    } catch {
        // If filesystem is read-only, keep the generated secret in memory
    }
    cachedSecret = generated;
    return cachedSecret;
}

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.scryptSync(password, salt, 64).toString("hex");
    return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
    if (!storedHash || typeof storedHash !== "string") return false;
    const parts = storedHash.split(":");
    if (parts.length !== 2) return false;
    const [salt, originalHex] = parts;
    const originalBuf = Buffer.from(originalHex, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (originalBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(originalBuf, derivedBuf);
}

function toBase64Url(input) {
    return Buffer.from(input)
        .toString("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}

function fromBase64Url(str) {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
    return Buffer.from(padded, "base64").toString("utf8");
}

function signToken(payload, expiresInSeconds = 7 * 24 * 60 * 60) {
    const now = Math.floor(Date.now() / 1000);
    const header = toBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const body = toBase64Url(
        JSON.stringify({
            ...payload,
            iat: now,
            exp: now + expiresInSeconds
        })
    );
    const signature = crypto
        .createHmac("sha256", getJwtSecret())
        .update(`${header}.${body}`)
        .digest("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
    return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
    if (!token || typeof token !== "string") {
        throw new Error("Missing token");
    }
    const parts = token.split(".");
    if (parts.length !== 3) {
        throw new Error("Malformed token");
    }
    const [header, body, signature] = parts;
    const expected = crypto
        .createHmac("sha256", getJwtSecret())
        .update(`${header}.${body}`)
        .digest("base64")
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        throw new Error("Invalid token signature");
    }

    const payload = JSON.parse(fromBase64Url(body));
    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < now) {
        throw new Error("Token expired");
    }
    return payload;
}

module.exports = {
    hashPassword,
    verifyPassword,
    signToken,
    verifyToken
};
