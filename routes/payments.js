const express = require("express");
const {
    PASSERELLES_API,
    masquerCle,
    hasherSecret
} = require("../config/paymentGateways");

function creerRouteurPaiements({ db, requireAdmin, obtenirWalletKey, assurerWallet, nettoyerTexte, normaliserTelephone, MONTANT_MIN, MONTANT_MAX }) {
    const router = express.Router();
    const nomsPasserelles = PASSERELLES_API.map((p) => p.name);

    // Lister les passerelles de paiement et leur statut (Admin uniquement)
    router.get("/providers", requireAdmin, (req, res) => {
        try {
            const providers = db.prepare(`
                SELECT provider_name, mode, merchant_id, api_key_masked, callback_url, actif, updated_at
                FROM payment_providers
                ORDER BY rowid ASC
            `).all();

            res.json({
                success: true,
                webhook_endpoint: "/api/payments/webhook",
                checkout_endpoint: "/api/payments/checkout",
                providers
            });
        } catch (error) {
            console.error("Erreur lecture passerelles :", error);
            res.status(500).json({ success: false, message: "Impossible de charger les passerelles." });
        }
    });

    // Enregistrer les clés API et paramètres d'une passerelle (Admin uniquement)
    router.post("/providers", requireAdmin, (req, res) => {
        try {
            const body = req.body || {};
            const providerName = nettoyerTexte(body.provider_name || "", 60);
            const mode = body.mode === "PRODUCTION" ? "PRODUCTION" : "SANDBOX";
            const merchantId = nettoyerTexte(body.merchant_id || "", 80);
            const apiKey = typeof body.api_key === "string" ? body.api_key.trim() : "";
            const apiSecret = typeof body.api_secret === "string" ? body.api_secret.trim() : "";
            const callbackUrl = nettoyerTexte(body.callback_url || "", 180);
            const actif = body.actif ? 1 : 0;

            if (!nomsPasserelles.includes(providerName)) {
                return res.status(400).json({ success: false, message: "Passerelle API inconnue." });
            }

            const existant = db.prepare("SELECT * FROM payment_providers WHERE provider_name = ?").get(providerName);
            const apiKeyMasked = apiKey ? masquerCle(apiKey) : (existant ? existant.api_key_masked : "");
            const apiKeyHash = apiKey ? hasherSecret(apiKey) : (existant ? existant.api_key_hash : "");
            const apiSecretHash = apiSecret ? hasherSecret(apiSecret) : (existant ? existant.api_secret_hash : "");

            if (mode === "PRODUCTION" && actif === 1 && (!merchantId || !apiKeyHash)) {
                return res.status(400).json({
                    success: false,
                    message: "En mode Production actif, renseignez l'ID Marchand et la Clé API."
                });
            }

            db.prepare(`
                UPDATE payment_providers
                SET mode = ?, merchant_id = ?, api_key_masked = ?, api_key_hash = ?, api_secret_hash = ?, callback_url = ?, actif = ?, updated_at = CURRENT_TIMESTAMP
                WHERE provider_name = ?
            `).run(mode, merchantId, apiKeyMasked, apiKeyHash, apiSecretHash, callbackUrl, actif, providerName);

            const providers = db.prepare(`
                SELECT provider_name, mode, merchant_id, api_key_masked, callback_url, actif, updated_at
                FROM payment_providers
                ORDER BY rowid ASC
            `).all();

            res.json({
                success: true,
                message: `Configuration « ${providerName} » enregistrée (${mode}).`,
                providers
            });
        } catch (error) {
            console.error("Erreur config passerelle :", error);
            res.status(500).json({ success: false, message: "Erreur lors de la sauvegarde de l'API." });
        }
    });

    // Initier un paiement checkout (Sandbox ou API configurée)
    router.post("/checkout", (req, res) => {
        try {
            const walletKey = obtenirWalletKey(req);
            const body = req.body || {};
            const montant = Number(body.montant);
            const provider = nettoyerTexte(body.provider || "Wave", 40);
            const telephone = normaliserTelephone(body.telephone || "");

            if (!Number.isSafeInteger(montant) || montant < MONTANT_MIN || montant > MONTANT_MAX) {
                return res.status(400).json({
                    success: false,
                    message: "Montant invalide (100 à 2 000 000 FCFA)."
                });
            }

            if (telephone.length < 8) {
                return res.status(400).json({
                    success: false,
                    message: "Numéro de téléphone requis."
                });
            }

            const reference = `PAY-${Date.now().toString().slice(-6)}`;
            assurerWallet(walletKey);

            db.prepare(`
                INSERT INTO wallet_transactions (
                    reference, wallet_key, type, titre, sous_titre, mode_paiement,
                    numero_telephone, montant, frais, montant_net, signe, statut
                )
                VALUES (?, ?, 'CHECKOUT', 'Paiement initié', ?, ?, ?, ?, 0, ?, '+', 'EN_ATTENTE')
            `).run(reference, walletKey, `${provider} • En attente`, provider, telephone, montant, montant);

            res.status(201).json({
                success: true,
                reference,
                statut: "EN_ATTENTE",
                provider,
                montant,
                webhook_url: "/api/payments/webhook",
                message: `Paiement ${reference} initié en attente de confirmation webhook.`
            });
        } catch (error) {
            console.error("Erreur checkout :", error);
            res.status(500).json({ success: false, message: "Impossible d'initier le paiement." });
        }
    });

    // Webhook de confirmation automatique depuis l'opérateur / agrégateur
    router.post("/webhook", (req, res) => {
        try {
            const body = req.body || {};
            const reference = nettoyerTexte(body.reference || "", 40).toUpperCase();
            const statut = nettoyerTexte(body.statut || "CONFIRMEE", 20).toUpperCase();

            if (!reference || !["CONFIRMEE", "ANNULEE", "EN_ATTENTE"].includes(statut)) {
                return res.status(400).json({ success: false, message: "Payload webhook invalide." });
            }

            const tx = db.prepare("SELECT * FROM wallet_transactions WHERE UPPER(reference) = ?").get(reference);
            if (!tx) {
                return res.status(404).json({ success: false, message: "Référence introuvable." });
            }

            if (tx.statut !== "CONFIRMEE" && statut === "CONFIRMEE" && tx.signe === "+") {
                assurerWallet(tx.wallet_key);
                db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_key = ?")
                    .run(tx.montant, tx.wallet_key);
            }

            db.prepare("UPDATE wallet_transactions SET statut = ? WHERE id = ?").run(statut, tx.id);
            db.prepare("UPDATE simulations SET statut = ? WHERE UPPER(reference) = ?").run(statut, reference);

            res.json({
                success: true,
                reference,
                statut,
                message: `Webhook traité : ${reference} -> ${statut}.`
            });
        } catch (error) {
            console.error("Erreur webhook :", error);
            res.status(500).json({ success: false, message: "Erreur de traitement webhook." });
        }
    });

    return router;
}

module.exports = creerRouteurPaiements;
