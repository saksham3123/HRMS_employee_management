// Simple per-IP rate limit kept in memory. Fine for a single server; the
// counts reset when the server restarts.
const rateLimit = ({ windowMs, max, message = "Too many requests. Try again later." }) => {
    const hits = new Map(); // ip -> { count, resetAt }

    // Drop expired entries now and then so the map doesn't grow forever.
    setInterval(() => {
        const now = Date.now();
        for (const [ip, entry] of hits) {
            if (entry.resetAt <= now) hits.delete(ip);
        }
    }, windowMs).unref();

    return (req, res, next) => {
        const now = Date.now();
        const ip = req.ip;
        let entry = hits.get(ip);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(ip, entry);
        }

        entry.count += 1;

        if (entry.count > max) {
            res.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
            return res.status(429).json({ message });
        }

        next();
    };
};

export default rateLimit;
