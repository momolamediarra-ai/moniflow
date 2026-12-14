const express = require("express");
const crypto = require("crypto");

function creerRouteurAdmin({ db, nettoyerTexte }) {
    const router = express.Router();
    const adminSessions = new Set();

    function getAdminCredentials() {
        return {
            username: (process.env.ADMIN_USERNAME || "admin").trim(),
            password: (process.env.ADMIN_PASSWORD || "moniflow-admin").trim()
        };
    }

    function egaliteSecurisee(a, b) {
        const bufA = Buffer.from(String(a));
        const bufB = Buffer.from(String(b));
        if (bufA.length !== bufB.length) return false;
        return crypto.timingSafeEqual(bufA, bufB);
    }

    function requireAdmin(req, res, next) {
        const auth = req.headers.authorization || "";
        if (!auth.startsWith("Bearer ")) {
            return res.status(401).json({ success: false, message: "Accès administrateur requis." });
        }
        const token = auth.slice(7).trim();
        if (!token || !adminSessions.has(token)) {
            return res.status(401).json({ success: false, message: "Session administrateur expirée ou invalide." });
        }
        next();
    }

    router.post("/login", (req, res) => {
        const body = req.body || {};
        const username = nettoyerTexte(body.username || "", 60);
        const password = typeof body.password === "string" ? body.password : "";
        const creds = getAdminCredentials();

        if (!egaliteSecurisee(username, creds.username) || !egaliteSecurisee(password, creds.password)) {
            return res.status(401).json({
                success: false,
                message: "Identifiant ou mot de passe administrateur incorrect."
            });
        }

        const token = crypto.randomBytes(28).toString("hex");
        adminSessions.add(token);

        res.json({
            success: true,
            token,
            admin: { username: creds.username },
            message: "Connexion administrateur réussie."
        });
    });

    router.post("/logout", requireAdmin, (req, res) => {
        const token = (req.headers.authorization || "").slice(7).trim();
        adminSessions.delete(token);
        res.json({ success: true, message: "Déconnecté." });
    });

    router.get("/dashboard", requireAdmin, (req, res) => {
        try {
            const usersCount = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
            const totalBalance = db.prepare("SELECT COALESCE(SUM(balance), 0) AS s FROM wallets").get().s;
            const txStats = db.prepare(`
                SELECT
                    COUNT(*) AS total_tx,
                    COALESCE(SUM(CASE WHEN type = 'TRANSFERT' THEN montant ELSE 0 END), 0) AS volume_transferts,
                    COALESCE(SUM(frais), 0) AS total_frais
                FROM wallet_transactions
            `).get();
            const simCount = db.prepare("SELECT COUNT(*) AS c FROM simulations").get().c;
            const demandesAttente = db.prepare("SELECT COUNT(*) AS c FROM demandes WHERE statut = 'EN_ATTENTE'").get().c;
            const messagesCount = db.prepare("SELECT COUNT(*) AS c FROM contact_messages").get().c;

            const transactions = db.prepare(`
                SELECT * FROM wallet_transactions
                ORDER BY id DESC
                LIMIT 60
            `).all();

            const users = db.prepare(`
                SELECT id, provider, nom, prenom, telephone, email, operateur_prefere, cgu_accepted_at, date_creation
                FROM users
                ORDER BY id DESC
                LIMIT 50
            `).all();

            const messages = db.prepare(`
                SELECT * FROM contact_messages
                ORDER BY id DESC
                LIMIT 50
            `).all();

            const coffres = db.prepare(`
                SELECT id, wallet_key, nom, objectif, solde, date_creation
                FROM coffres
                ORDER BY id DESC
                LIMIT 40
            `).all();

            res.json({
                success: true,
                stats: {
                    users_count: Number(usersCount) || 0,
                    total_balance: Number(totalBalance) || 0,
                    total_tx: Number(txStats.total_tx) || 0,
                    volume_transferts: Number(txStats.volume_transferts) || 0,
                    total_frais: Number(txStats.total_frais) || 0,
                    sim_count: Number(simCount) || 0,
                    demandes_attente: Number(demandesAttente) || 0,
                    messages_count: Number(messagesCount) || 0
                },
                transactions,
                users,
                messages,
                coffres
            });
        } catch (error) {
            console.error("Erreur dashboard admin :", error);
            res.status(500).json({ success: false, message: "Impossible de charger le tableau de bord." });
        }
    });

    router.patch("/transactions/:id", requireAdmin, (req, res) => {
        try {
            const id = Number(req.params.id);
            const statut = nettoyerTexte((req.body && req.body.statut) || "", 20).toUpperCase();

            if (!Number.isSafeInteger(id) || id <= 0 || !["CONFIRMEE", "EN_ATTENTE", "ANNULEE"].includes(statut)) {
                return res.status(400).json({ success: false, message: "Paramètres invalides." });
            }

            const tx = db.prepare("SELECT * FROM wallet_transactions WHERE id = ?").get(id);
            if (!tx) {
                return res.status(404).json({ success: false, message: "Transaction introuvable." });
            }

            if (tx.statut !== "CONFIRMEE" && statut === "CONFIRMEE" && tx.signe === "+") {
                db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_key = ?")
                    .run(tx.montant, tx.wallet_key);
            }

            db.prepare("UPDATE wallet_transactions SET statut = ? WHERE id = ?").run(statut, id);
            db.prepare("UPDATE simulations SET statut = ? WHERE UPPER(reference) = ?").run(statut, tx.reference.toUpperCase());

            res.json({ success: true, message: `Transaction ${tx.reference} passée en ${statut}.` });
        } catch (error) {
            console.error("Erreur admin transaction :", error);
            res.status(500).json({ success: false, message: "Erreur de mise à jour." });
        }
    });

    router.delete("/messages/:id", requireAdmin, (req, res) => {
        try {
            const id = Number(req.params.id);
            if (!Number.isSafeInteger(id) || id <= 0) {
                return res.status(400).json({ success: false, message: "ID invalide." });
            }
            db.prepare("DELETE FROM contact_messages WHERE id = ?").run(id);
            res.json({ success: true, message: "Message supprimé." });
        } catch (error) {
            console.error("Erreur suppression message :", error);
            res.status(500).json({ success: false, message: "Impossible de supprimer le message." });
        }
    });

    return { router, requireAdmin };
}

module.exports = creerRouteurAdmin;
