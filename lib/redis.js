module.exports = async function redis(command) {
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
};
