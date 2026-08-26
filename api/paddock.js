const KEY = "daily-farm:paddock";

function empty() {
    return { cowCount: 0, grassOn: false, startDate: null, history: [] };
}

function parseHistory(raw) {
    if (!Array.isArray(raw)) {
        return [];
    }
    return raw.slice(0, 80).map((item) => ({
        cows: Math.max(0, Number(item.cows ?? item.cowCount) || 0),
        days: Math.max(0, Number(item.days) || 0),
        startDate: item.startDate || null,
        endDate: item.endDate || null,
    })).filter((item) => item.startDate && item.endDate);
}

function parsePaddock(raw) {
    if (!raw) {
        return empty();
    }
    const data = typeof raw === "string" ? JSON.parse(raw) : raw;
    return {
        cowCount: Math.max(0, Number(data.cowCount) || 0),
        grassOn: Boolean(data.grassOn),
        startDate: data.startDate || null,
        history: parseHistory(data.history),
    };
}

async function redis(command) {
    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) {
        throw new Error("Missing Upstash environment variables.");
    }
    const res = await fetch(url, {
        method: "POST",
        headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
        },
        body: JSON.stringify(command),
    });
    const text = await res.text();
    if (!text) {
        throw new Error("Empty response from Upstash.");
    }
    const data = JSON.parse(text);
    if (data.error) {
        throw new Error(data.error);
    }
    return data.result;
}

function readBody(req) {
    if (!req.body) {
        return {};
    }
    if (typeof req.body === "string") {
        return req.body ? JSON.parse(req.body) : {};
    }
    return req.body;
}

module.exports = async function handler(req, res) {
    res.setHeader("Content-Type", "application/json");
    try {
        if (req.method === "GET") {
            const raw = await redis(["GET", KEY]);
            return res.status(200).json(parsePaddock(raw));
        }
        if (req.method === "POST") {
            const paddock = parsePaddock(readBody(req));
            await redis(["SET", KEY, JSON.stringify(paddock)]);
            return res.status(200).json(paddock);
        }
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({ error: "Method not allowed" });
    } catch (err) {
        return res.status(500).json({ error: err.message || "Server error" });
    }
};
