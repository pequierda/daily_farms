const redis = require("../lib/redis");

const KEY = "daily-farm:visits";
const LIMIT = 100;

function header(req, name) {
    const value = req.headers[name];
    if (Array.isArray(value)) {
        return value[0] ? String(value[0]) : "";
    }
    return value ? String(value) : "";
}

function decodeHeader(value) {
    if (!value) {
        return "";
    }
    try {
        return decodeURIComponent(value.replace(/\+/g, " "));
    } catch {
        return value;
    }
}

function clientIp(req) {
    const forwarded = header(req, "x-forwarded-for") || header(req, "x-real-ip") || header(req, "x-vercel-forwarded-for");
    let ip = forwarded.split(",")[0].trim();
    if (ip.startsWith("::ffff:")) {
        ip = ip.slice(7);
    }
    return ip || req.socket?.remoteAddress || "unknown";
}

function locationOf(req) {
    const city = decodeHeader(header(req, "x-vercel-ip-city"));
    const region = decodeHeader(header(req, "x-vercel-ip-country-region"));
    const country = decodeHeader(header(req, "x-vercel-ip-country"));
    const parts = [city, region, country].filter(Boolean);
    return parts.length ? parts.join(", ") : "Unknown";
}

function parseVisit(raw) {
    try {
        const data = typeof raw === "string" ? JSON.parse(raw) : raw;
        return {
            at: data.at || "",
            ip: String(data.ip || "unknown"),
            location: String(data.location || "Unknown"),
        };
    } catch {
        return null;
    }
}

async function listVisits() {
    const rows = (await redis(["LRANGE", KEY, "0", String(LIMIT - 1)])) || [];
    return rows.map(parseVisit).filter(Boolean);
}

async function recordVisit(req) {
    const visit = {
        at: new Date().toISOString(),
        ip: clientIp(req),
        location: locationOf(req),
    };
    await redis(["LPUSH", KEY, JSON.stringify(visit)]);
    await redis(["LTRIM", KEY, "0", String(LIMIT - 1)]);
    return listVisits();
}

module.exports = async function handler(req, res) {
    res.setHeader("Content-Type", "application/json");
    try {
        if (req.method === "GET") {
            return res.status(200).json({ visits: await listVisits() });
        }
        if (req.method === "POST") {
            return res.status(200).json({ visits: await recordVisit(req) });
        }
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "Method not allowed" });
    } catch (err) {
        return res.status(500).json({ error: err.message || "Server error" });
    }
};
