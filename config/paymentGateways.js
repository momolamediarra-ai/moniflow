const crypto = require("crypto");

const PASSERELLES_API = [
    {
        name: "Wave Business",
        envKey: "WAVE_API_KEY",
        envMerchant: "WAVE_MERCHANT_ID"
    },
    {
        name: "Orange Money API",
        envKey: "ORANGE_CLIENT_ID",
        envMerchant: "ORANGE_MERCHANT_ID"
    },
    {
        name: "MTN MoMo API",
        envKey: "MTN_API_KEY",
        envMerchant: "MTN_SUBSCRIPTION_KEY"
    },
    {
        name: "Moov Money API",
        envKey: "MOOV_API_KEY",
        envMerchant: "MOOV_MERCHANT_ID"
    },
    {
        name: "Agrégateur (CinetPay / PayDunya / EasyChange)",
        envKey: "AGGREGATOR_API_KEY",
        envMerchant: "AGGREGATOR_SITE_ID"
    }
];

function masquerCle(cle) {
    if (typeof cle !== "string" || cle.trim().length === 0) return "";
    const propre = cle.trim();
    if (propre.length <= 6) return "••••••";
    return `${propre.slice(0, 4)}••••${propre.slice(-4)}`;
}

function hasherSecret(secret) {
    if (typeof secret !== "string" || !secret.trim()) return "";
    return crypto.createHash("sha256").update(secret.trim()).digest("hex");
}

function initialiserPasserelles(db) {
    const ins = db.prepare(`
        INSERT OR IGNORE INTO payment_providers (provider_name, mode, actif)
        VALUES (?, 'SANDBOX', 0)
    `);

    for (const p of PASSERELLES_API) {
        ins.run(p.name);

        const envKey = process.env[p.envKey] || "";
        const envMerchant = process.env[p.envMerchant] || "";
        if (envKey || envMerchant) {
            db.prepare(`
                UPDATE payment_providers
                SET merchant_id = CASE WHEN merchant_id = '' THEN ? ELSE merchant_id END,
                    api_key_masked = CASE WHEN api_key_masked = '' THEN ? ELSE api_key_masked END,
                    api_key_hash = CASE WHEN api_key_hash = '' THEN ? ELSE api_key_hash END
                WHERE provider_name = ?
            `).run(envMerchant, masquerCle(envKey), hasherSecret(envKey), p.name);
        }
    }
}

module.exports = {
    PASSERELLES_API,
    masquerCle,
    hasherSecret,
    initialiserPasserelles
};
