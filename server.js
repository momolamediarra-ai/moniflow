const express = require("express");
const path = require("path");
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");
const { initialiserPasserelles } = require("./config/paymentGateways");
const creerRouteurPaiements = require("./routes/payments");
const creerRouteurAdmin = require("./routes/admin");

// Chargement optionnel du fichier .env si présent
const envPath = path.join(__dirname, ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envPath);
}

const app = express();
const PORT = process.env.PORT || 3000;

const OPERATEURS = ["Wave", "Orange Money", "MTN Money", "Moov Money"];
const MODES_PAIEMENT = [
    "Solde MONIFLOW",
    "Wave",
    "Orange Money",
    "MTN Money",
    "Moov Money",
    "EasyChange Pay"
];
const TAUX_FRAIS = 0.01;
const TAUX_MARCHE_REFERENCE = 0.015;
const MONTANT_MIN = 100;
const MONTANT_MAX = 2000000;
const STATUTS_VALIDES = ["SIMULATION", "EN_ATTENTE", "CONFIRMEE", "ANNULEE"];

app.use(express.json({ limit: "64kb" }));

// En-têtes de sécurité standards
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
});

app.use((err, req, res, next) => {
    if (err && err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Format de requête JSON invalide."
        });
    }
    next(err);
});

const dossierDatabase = path.join(__dirname, "database");
if (!fs.existsSync(dossierDatabase)) {
    fs.mkdirSync(dossierDatabase, { recursive: true });
}
if (!fs.statSync(dossierDatabase).isDirectory()) {
    throw new Error("database doit être un dossier, pas un fichier.");
}

const cheminDatabase = path.join(dossierDatabase, "moniflow.db");
const db = new DatabaseSync(cheminDatabase);

console.log("Base de données MONIFLOW connectée !");

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider TEXT NOT NULL DEFAULT 'telephone',
        nom TEXT NOT NULL,
        prenom TEXT NOT NULL,
        telephone TEXT DEFAULT '',
        email TEXT DEFAULT '',
        operateur_prefere TEXT DEFAULT 'Wave',
        password_hash TEXT DEFAULT '',
        token TEXT NOT NULL,
        cgu_accepted_at TEXT DEFAULT '',
        date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS wallets (
        wallet_key TEXT PRIMARY KEY,
        balance INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS coffres (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        wallet_key TEXT NOT NULL,
        nom TEXT NOT NULL,
        objectif INTEGER NOT NULL DEFAULT 0,
        solde INTEGER NOT NULL DEFAULT 0,
        date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS demandes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        code TEXT NOT NULL,
        wallet_key TEXT NOT NULL,
        montant INTEGER NOT NULL,
        operateur TEXT NOT NULL,
        motif TEXT DEFAULT '',
        statut TEXT NOT NULL DEFAULT 'EN_ATTENTE',
        date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        reference TEXT NOT NULL,
        wallet_key TEXT NOT NULL,
        type TEXT NOT NULL,
        titre TEXT NOT NULL,
        sous_titre TEXT DEFAULT '',
        mode_paiement TEXT NOT NULL,
        operateur_depart TEXT DEFAULT '',
        operateur_arrivee TEXT DEFAULT '',
        numero_telephone TEXT DEFAULT '',
        montant INTEGER NOT NULL,
        frais INTEGER NOT NULL DEFAULT 0,
        montant_net INTEGER NOT NULL,
        signe TEXT NOT NULL,
        statut TEXT NOT NULL DEFAULT 'CONFIRMEE',
        date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS payment_providers (
        provider_name TEXT PRIMARY KEY,
        mode TEXT NOT NULL DEFAULT 'SANDBOX',
        merchant_id TEXT DEFAULT '',
        api_key_masked TEXT DEFAULT '',
        api_key_hash TEXT DEFAULT '',
        api_secret_hash TEXT DEFAULT '',
        callback_url TEXT DEFAULT '',
        actif INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS simulations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        operateur_depart TEXT NOT NULL,
        operateur_arrivee TEXT NOT NULL,
        montant INTEGER NOT NULL,
        frais INTEGER NOT NULL,
        montant_recu INTEGER NOT NULL,
        date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS contact_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket TEXT NOT NULL,
        nom TEXT NOT NULL,
        contact TEXT NOT NULL,
        sujet TEXT NOT NULL,
        message TEXT NOT NULL,
        date_creation TEXT DEFAULT CURRENT_TIMESTAMP
    );
`);

function assurerColonnes() {
    const simCols = new Set(db.prepare("PRAGMA table_info(simulations)").all().map((c) => c.name));
    if (!simCols.has("reference")) db.exec("ALTER TABLE simulations ADD COLUMN reference TEXT");
    if (!simCols.has("mode")) db.exec("ALTER TABLE simulations ADD COLUMN mode TEXT DEFAULT 'envoi'");
    if (!simCols.has("note")) db.exec("ALTER TABLE simulations ADD COLUMN note TEXT DEFAULT ''");
    if (!simCols.has("statut")) db.exec("ALTER TABLE simulations ADD COLUMN statut TEXT DEFAULT 'SIMULATION'");
    if (!simCols.has("user_id")) db.exec("ALTER TABLE simulations ADD COLUMN user_id INTEGER");

    const userCols = new Set(db.prepare("PRAGMA table_info(users)").all().map((c) => c.name));
    if (!userCols.has("cgu_accepted_at")) db.exec("ALTER TABLE users ADD COLUMN cgu_accepted_at TEXT DEFAULT ''");

    const sansRef = db.prepare("SELECT id FROM simulations WHERE reference IS NULL OR reference = ''").all();
    const majRef = db.prepare("UPDATE simulations SET reference = ? WHERE id = ?");
    for (const row of sansRef) {
        majRef.run(`MF-${String(row.id).padStart(4, "0")}`, row.id);
    }

    initialiserPasserelles(db);
}

assurerColonnes();

function nettoyerTexte(valeur, maxLen = 120) {
    if (typeof valeur !== "string") return "";
    return valeur.trim().replace(/\s+/g, " ").slice(0, maxLen);
}

function normaliserTelephone(tel) {
    if (typeof tel !== "string") return "";
    return tel.replace(/[^\d+]/g, "").slice(0, 20);
}

function hasherMotDePasse(motDePasse) {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(motDePasse, salt, 64).toString("hex");
    return `${salt}:${hash}`;
}

function verifierMotDePasse(motDePasse, stored) {
    if (!stored || !stored.includes(":")) return false;
    const [salt, original] = stored.split(":");
    const derived = crypto.scryptSync(motDePasse, salt, 64);
    const originalBuf = Buffer.from(original, "hex");
    if (derived.length !== originalBuf.length) return false;
    return crypto.timingSafeEqual(derived, originalBuf);
}

function genererToken() {
    return crypto.randomBytes(24).toString("hex");
}

function utilisateurPublic(user) {
    if (!user) return null;
    return {
        id: user.id,
        provider: user.provider,
        nom: user.nom,
        prenom: user.prenom,
        telephone: user.telephone,
        email: user.email,
        operateur_prefere: user.operateur_prefere,
        cgu_accepted_at: user.cgu_accepted_at,
        date_creation: user.date_creation
    };
}

function lireUtilisateurDepuisRequete(req) {
    const auth = req.headers.authorization || "";
    if (!auth.startsWith("Bearer ")) return null;
    const token = auth.slice(7).trim();
    if (!token) return null;
    return db.prepare("SELECT * FROM users WHERE token = ?").get(token) || null;
}

function obtenirWalletKey(req) {
    const user = lireUtilisateurDepuisRequete(req);
    return user ? `user_${user.id}` : "guest";
}

function assurerWallet(walletKey) {
    const existant = db.prepare("SELECT * FROM wallets WHERE wallet_key = ?").get(walletKey);
    if (existant) return existant;
    db.prepare("INSERT INTO wallets (wallet_key, balance) VALUES (?, 0)").run(walletKey);
    return db.prepare("SELECT * FROM wallets WHERE wallet_key = ?").get(walletKey);
}

function lireEtatWallet(walletKey) {
    const wallet = assurerWallet(walletKey);
    const coffres = db.prepare("SELECT * FROM coffres WHERE wallet_key = ? ORDER BY id DESC").all(walletKey);
    const demandes = db.prepare("SELECT * FROM demandes WHERE wallet_key = ? ORDER BY id DESC LIMIT 30").all(walletKey);
    const transactions = db.prepare("SELECT * FROM wallet_transactions WHERE wallet_key = ? ORDER BY id DESC LIMIT 50").all(walletKey);
    return {
        balance: Number(wallet.balance) || 0,
        coffres,
        demandes,
        transactions
    };
}

function calculerSimulation(somme, mode) {
    if (mode === "reception") {
        const montantEnvoye = Math.round(somme / (1 - TAUX_FRAIS));
        const frais = montantEnvoye - somme;
        return {
            montant: montantEnvoye,
            frais,
            montant_recu: somme
        };
    }

    const frais = Math.round(somme * TAUX_FRAIS);
    return {
        montant: somme,
        frais,
        montant_recu: somme - frais
    };
}

// Routes statiques sécurisées
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/index.html", (req, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/style.css", (req, res) => res.sendFile(path.join(__dirname, "style.css")));
app.get("/script.js", (req, res) => res.sendFile(path.join(__dirname, "script.js")));
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "admin.html")));
app.get("/admin.html", (req, res) => res.sendFile(path.join(__dirname, "admin.html")));
app.get("/admin.js", (req, res) => res.sendFile(path.join(__dirname, "admin.js")));
app.get("/manifest.json", (req, res) => res.sendFile(path.join(__dirname, "manifest.json")));

const dossierImage = path.join(__dirname, "image");
if (fs.existsSync(dossierImage) && fs.statSync(dossierImage).isDirectory()) {
    app.use("/image", express.static(dossierImage));
}

app.get("/api/test", (req, res) => {
    const total = db.prepare("SELECT COUNT(*) AS count FROM simulations").get().count;
    res.json({
        success: true,
        message: "Serveur MONIFLOW opérationnel !",
        simulations_enregistrees: total
    });
});

// ==================== AUTHENTIFICATION ====================
app.post("/api/auth/telephone", (req, res) => {
    try {
        const body = req.body || {};
        const action = body.action === "login" ? "login" : "register";
        const nom = nettoyerTexte(body.nom, 60);
        const prenom = nettoyerTexte(body.prenom, 60);
        const telephone = normaliserTelephone(body.telephone || "");
        const email = nettoyerTexte(body.email || "", 100);
        const operateurPrefere = OPERATEURS.includes(body.operateur_prefere)
            ? body.operateur_prefere
            : "Wave";
        const motDePasse = typeof body.mot_de_passe === "string" ? body.mot_de_passe : "";
        const acceptCgu = Boolean(body.accept_cgu);

        if (telephone.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Veuillez saisir un numéro de téléphone valide (au moins 8 chiffres)."
            });
        }

        if (motDePasse.length < 4) {
            return res.status(400).json({
                success: false,
                message: "Votre mot de passe MONIFLOW doit contenir au moins 4 caractères."
            });
        }

        const existant = db.prepare("SELECT * FROM users WHERE telephone = ?").get(telephone);

        if (action === "login") {
            if (!existant) {
                return res.status(404).json({
                    success: false,
                    message: "Aucun compte trouvé avec ce numéro. Créez votre profil d'abord."
                });
            }
            if (!verifierMotDePasse(motDePasse, existant.password_hash)) {
                return res.status(401).json({
                    success: false,
                    message: "Mot de passe incorrect pour ce numéro."
                });
            }
            const token = genererToken();
            db.prepare("UPDATE users SET token = ? WHERE id = ?").run(token, existant.id);
            const maj = db.prepare("SELECT * FROM users WHERE id = ?").get(existant.id);
            assurerWallet(`user_${maj.id}`);
            return res.json({
                success: true,
                message: `Bienvenue ${maj.prenom} ${maj.nom} !`,
                token,
                user: utilisateurPublic(maj)
            });
        }

        if (!acceptCgu) {
            return res.status(400).json({
                success: false,
                message: "Veuillez accepter les Conditions Générales d'Utilisation et la Politique de Confidentialité."
            });
        }

        if (nom.length < 2 || prenom.length < 2) {
            return res.status(400).json({
                success: false,
                message: "Veuillez renseigner votre nom et votre prénom."
            });
        }

        if (existant) {
            return res.status(409).json({
                success: false,
                message: "Ce numéro possède déjà un compte. Utilisez l'onglet Connexion."
            });
        }

        const token = genererToken();
        const passwordHash = hasherMotDePasse(motDePasse);
        const cguDate = new Date().toISOString();

        const info = db.prepare(`
            INSERT INTO users (provider, nom, prenom, telephone, email, operateur_prefere, password_hash, token, cgu_accepted_at)
            VALUES ('telephone', ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(nom, prenom, telephone, email, operateurPrefere, passwordHash, token, cguDate);

        const nouveau = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(info.lastInsertRowid));
        assurerWallet(`user_${nouveau.id}`);
        res.status(201).json({
            success: true,
            message: `Compte créé avec succès ! Bienvenue ${nouveau.prenom}.`,
            token,
            user: utilisateurPublic(nouveau)
        });
    } catch (error) {
        console.error("Erreur auth téléphone :", error);
        res.status(500).json({ success: false, message: "Erreur lors de la connexion par téléphone." });
    }
});

app.post("/api/auth/google", (req, res) => {
    try {
        const body = req.body || {};
        const nom = nettoyerTexte(body.nom, 60);
        const prenom = nettoyerTexte(body.prenom, 60);
        const email = nettoyerTexte(body.email, 100).toLowerCase();
        const telephone = normaliserTelephone(body.telephone || "");
        const operateurPrefere = OPERATEURS.includes(body.operateur_prefere)
            ? body.operateur_prefere
            : "Wave";
        const acceptCgu = body.accept_cgu !== false;

        if (!acceptCgu) {
            return res.status(400).json({
                success: false,
                message: "Veuillez accepter les Conditions Générales d'Utilisation."
            });
        }

        if (!email.includes("@") || email.length < 5) {
            return res.status(400).json({
                success: false,
                message: "Veuillez entrer une adresse Gmail / Google valide."
            });
        }

        if (nom.length < 2 || prenom.length < 2) {
            return res.status(400).json({
                success: false,
                message: "Veuillez renseigner votre nom et votre prénom."
            });
        }

        const existant = db.prepare("SELECT * FROM users WHERE LOWER(email) = ?").get(email);
        const token = genererToken();
        const cguDate = new Date().toISOString();

        if (existant) {
            db.prepare(`
                UPDATE users
                SET provider = 'google',
                    nom = ?,
                    prenom = ?,
                    telephone = CASE WHEN ? != '' THEN ? ELSE telephone END,
                    operateur_prefere = ?,
                    token = ?,
                    cgu_accepted_at = CASE WHEN cgu_accepted_at = '' THEN ? ELSE cgu_accepted_at END
                WHERE id = ?
            `).run(nom, prenom, telephone, telephone, operateurPrefere, token, cguDate, existant.id);

            const maj = db.prepare("SELECT * FROM users WHERE id = ?").get(existant.id);
            assurerWallet(`user_${maj.id}`);
            return res.json({
                success: true,
                message: `Connecté avec Google (${maj.email}) !`,
                token,
                user: utilisateurPublic(maj)
            });
        }

        const info = db.prepare(`
            INSERT INTO users (provider, nom, prenom, telephone, email, operateur_prefere, password_hash, token, cgu_accepted_at)
            VALUES ('google', ?, ?, ?, ?, ?, '', ?, ?)
        `).run(nom, prenom, telephone, email, operateurPrefere, token, cguDate);

        const nouveau = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(info.lastInsertRowid));
        assurerWallet(`user_${nouveau.id}`);
        res.status(201).json({
            success: true,
            message: `Compte Google connecté : ${nouveau.prenom} ${nouveau.nom} !`,
            token,
            user: utilisateurPublic(nouveau)
        });
    } catch (error) {
        console.error("Erreur auth Google :", error);
        res.status(500).json({ success: false, message: "Erreur lors de la connexion Google." });
    }
});

app.get("/api/auth/me", (req, res) => {
    const user = lireUtilisateurDepuisRequete(req);
    if (!user) {
        return res.status(401).json({ success: false, message: "Non connecté." });
    }
    res.json({ success: true, user: utilisateurPublic(user) });
});

app.patch("/api/auth/me", (req, res) => {
    const user = lireUtilisateurDepuisRequete(req);
    if (!user) {
        return res.status(401).json({ success: false, message: "Session expirée. Reconnectez-vous." });
    }

    const body = req.body || {};
    const nom = nettoyerTexte(body.nom, 60) || user.nom;
    const prenom = nettoyerTexte(body.prenom, 60) || user.prenom;
    const telephone = normaliserTelephone(body.telephone || "") || user.telephone;
    const email = nettoyerTexte(body.email || "", 100) || user.email;
    const operateurPrefere = OPERATEURS.includes(body.operateur_prefere)
        ? body.operateur_prefere
        : user.operateur_prefere;

    db.prepare(`
        UPDATE users
        SET nom = ?, prenom = ?, telephone = ?, email = ?, operateur_prefere = ?
        WHERE id = ?
    `).run(nom, prenom, telephone, email, operateurPrefere, user.id);

    const maj = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
    res.json({ success: true, message: "Profil mis à jour.", user: utilisateurPublic(maj) });
});

// ==================== ADMINISTRATION & PASSERELLES API ====================
const adminModule = creerRouteurAdmin({ db, nettoyerTexte });
app.use("/api/admin", adminModule.router);

app.use(
    "/api/payments",
    creerRouteurPaiements({
        db,
        requireAdmin: adminModule.requireAdmin,
        obtenirWalletKey,
        assurerWallet,
        nettoyerTexte,
        normaliserTelephone,
        MONTANT_MIN,
        MONTANT_MAX
    })
);

// ==================== WALLET, PAIEMENT, COFFRES & DEMANDES ====================
app.get("/api/wallet", (req, res) => {
    try {
        const walletKey = obtenirWalletKey(req);
        res.json({ success: true, ...lireEtatWallet(walletKey) });
    } catch (error) {
        console.error("Erreur wallet :", error);
        res.status(500).json({ success: false, message: "Impossible de charger le portefeuille." });
    }
});

app.post("/api/wallet/recharger", (req, res) => {
    try {
        const walletKey = obtenirWalletKey(req);
        const body = req.body || {};
        const montant = Number(body.montant);
        const modePaiement = nettoyerTexte(body.mode_paiement || "", 40);
        const telephone = normaliserTelephone(body.telephone || "");

        const modesRecharge = ["Wave", "Orange Money", "MTN Money", "Moov Money"];
        if (!modesRecharge.includes(modePaiement)) {
            return res.status(400).json({
                success: false,
                message: "Veuillez choisir un mode de paiement valide pour recharger."
            });
        }

        if (!Number.isSafeInteger(montant) || montant < MONTANT_MIN || montant > MONTANT_MAX) {
            return res.status(400).json({
                success: false,
                message: "Le montant doit être un nombre entier entre 100 et 2 000 000 FCFA."
            });
        }

        if (telephone.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Veuillez saisir le numéro de téléphone utilisé pour le paiement."
            });
        }

        assurerWallet(walletKey);
        db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_key = ?")
            .run(montant, walletKey);

        const ref = `RCH-${Date.now().toString().slice(-6)}`;
        db.prepare(`
            INSERT INTO wallet_transactions (
                reference, wallet_key, type, titre, sous_titre, mode_paiement,
                numero_telephone, montant, frais, montant_net, signe, statut
            )
            VALUES (?, ?, 'RECHARGEMENT', 'Rechargement', ?, ?, ?, ?, 0, ?, '+', 'CONFIRMEE')
        `).run(ref, walletKey, `${modePaiement} • ${telephone}`, modePaiement, telephone, montant, montant);

        res.status(201).json({
            success: true,
            reference: ref,
            message: `Rechargement de ${montant.toLocaleString("fr-FR")} F confirmé via ${modePaiement} !`,
            ...lireEtatWallet(walletKey)
        });
    } catch (error) {
        console.error("Erreur rechargement :", error);
        res.status(500).json({ success: false, message: "Erreur lors du rechargement." });
    }
});

app.post("/api/wallet/transfert", (req, res) => {
    try {
        const walletKey = obtenirWalletKey(req);
        const user = lireUtilisateurDepuisRequete(req);
        const body = req.body || {};

        const depart = nettoyerTexte(body.depart || "", 30);
        const arrivee = nettoyerTexte(body.arrivee || "", 30);
        const modePaiement = nettoyerTexte(body.mode_paiement || "", 40);
        const telephone = normaliserTelephone(body.telephone || "");
        const note = nettoyerTexte(body.note || "", 80);
        const mode = body.mode === "reception" ? "reception" : "envoi";
        const somme = Number(body.montant);

        if (!OPERATEURS.includes(depart) || !OPERATEURS.includes(arrivee)) {
            return res.status(400).json({ success: false, message: "Opérateur invalide." });
        }

        if (depart === arrivee) {
            return res.status(400).json({ success: false, message: "Choisissez deux opérateurs différents." });
        }

        if (!MODES_PAIEMENT.includes(modePaiement)) {
            return res.status(400).json({ success: false, message: "Veuillez sélectionner un mode de paiement." });
        }

        if (!Number.isSafeInteger(somme) || somme < MONTANT_MIN || somme > MONTANT_MAX) {
            return res.status(400).json({
                success: false,
                message: "Le montant doit être compris entre 100 et 2 000 000 FCFA."
            });
        }

        if (modePaiement !== "Solde MONIFLOW" && telephone.length < 8) {
            return res.status(400).json({
                success: false,
                message: "Saisissez le numéro de téléphone lié au paiement (min. 8 chiffres)."
            });
        }

        const calcul = calculerSimulation(somme, mode);
        const wallet = assurerWallet(walletKey);

        if (modePaiement === "Solde MONIFLOW" && wallet.balance < calcul.montant) {
            return res.status(400).json({
                success: false,
                message: `Solde insuffisant (${wallet.balance.toLocaleString("fr-FR")} F disponible pour ${calcul.montant.toLocaleString("fr-FR")} F requis).`
            });
        }

        if (modePaiement === "Solde MONIFLOW") {
            db.prepare("UPDATE wallets SET balance = balance - ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_key = ?")
                .run(calcul.montant, walletKey);
        }

        const simInsert = db.prepare(`
            INSERT INTO simulations (
                operateur_depart, operateur_arrivee, montant, frais, montant_recu, mode, note, statut, user_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 'CONFIRMEE', ?)
        `).run(depart, arrivee, calcul.montant, calcul.frais, calcul.montant_recu, mode, note, user ? user.id : null);

        const simId = Number(simInsert.lastInsertRowid);
        const reference = `MF-${String(simId).padStart(4, "0")}`;
        db.prepare("UPDATE simulations SET reference = ? WHERE id = ?").run(reference, simId);

        db.prepare(`
            INSERT INTO wallet_transactions (
                reference, wallet_key, type, titre, sous_titre, mode_paiement,
                operateur_depart, operateur_arrivee, numero_telephone,
                montant, frais, montant_net, signe, statut
            )
            VALUES (?, ?, 'TRANSFERT', ?, ?, ?, ?, ?, ?, ?, ?, ?, '-', 'CONFIRMEE')
        `).run(
            reference,
            walletKey,
            `${depart} ➔ ${arrivee}`,
            `Payé par ${modePaiement}${note ? ` • ${note}` : ""}`,
            modePaiement,
            depart,
            arrivee,
            telephone,
            calcul.montant,
            calcul.frais,
            calcul.montant_recu
        );

        res.status(201).json({
            success: true,
            reference,
            message: `Paiement confirmé (${reference}) via ${modePaiement} !`,
            transaction: {
                reference,
                operateur_depart: depart,
                operateur_arrivee: arrivee,
                mode_paiement: modePaiement,
                montant: calcul.montant,
                frais: calcul.frais,
                montant_recu: calcul.montant_recu,
                note
            },
            ...lireEtatWallet(walletKey)
        });
    } catch (error) {
        console.error("Erreur transfert paiement :", error);
        res.status(500).json({ success: false, message: "Erreur lors du paiement." });
    }
});

app.post("/api/coffres", (req, res) => {
    try {
        const walletKey = obtenirWalletKey(req);
        const nom = nettoyerTexte((req.body && req.body.nom) || "", 40);
        const objectif = Number((req.body && req.body.objectif) || 0);

        if (nom.length < 2) {
            return res.status(400).json({ success: false, message: "Donnez un nom à votre coffre (ex : Loyer)." });
        }

        if (!Number.isFinite(objectif) || objectif < 0) {
            return res.status(400).json({ success: false, message: "Objectif invalide." });
        }

        assurerWallet(walletKey);
        db.prepare("INSERT INTO coffres (wallet_key, nom, objectif, solde) VALUES (?, ?, ?, 0)")
            .run(walletKey, nom, Math.round(objectif));

        res.status(201).json({
            success: true,
            message: `Coffre « ${nom} » créé !`,
            ...lireEtatWallet(walletKey)
        });
    } catch (error) {
        console.error("Erreur coffre :", error);
        res.status(500).json({ success: false, message: "Impossible de créer le coffre." });
    }
});

app.post("/api/coffres/:id/mouvement", (req, res) => {
    try {
        const walletKey = obtenirWalletKey(req);
        const id = Number(req.params.id);
        const action = req.body && req.body.action === "retirer" ? "retirer" : "deposer";
        const montant = Number(req.body && req.body.montant);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({ success: false, message: "Coffre invalide." });
        }

        if (!Number.isSafeInteger(montant) || montant < MONTANT_MIN || montant > MONTANT_MAX) {
            return res.status(400).json({
                success: false,
                message: "Le montant doit être entre 100 et 2 000 000 FCFA."
            });
        }

        const coffre = db.prepare("SELECT * FROM coffres WHERE id = ? AND wallet_key = ?").get(id, walletKey);
        if (!coffre) {
            return res.status(404).json({ success: false, message: "Coffre introuvable." });
        }

        const wallet = assurerWallet(walletKey);

        if (action === "deposer") {
            if (wallet.balance < montant) {
                return res.status(400).json({
                    success: false,
                    message: "Solde insuffisant pour alimenter ce coffre."
                });
            }
            db.prepare("UPDATE wallets SET balance = balance - ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_key = ?")
                .run(montant, walletKey);
            db.prepare("UPDATE coffres SET solde = solde + ? WHERE id = ?").run(montant, id);

            const ref = `COF-${Date.now().toString().slice(-6)}`;
            db.prepare(`
                INSERT INTO wallet_transactions (
                    reference, wallet_key, type, titre, sous_titre, mode_paiement,
                    montant, frais, montant_net, signe, statut
                )
                VALUES (?, ?, 'COFFRE', 'Dépôt coffre', ?, 'Solde MONIFLOW', ?, 0, ?, '-', 'CONFIRMEE')
            `).run(ref, walletKey, coffre.nom, montant, montant);
        } else {
            if (coffre.solde < montant) {
                return res.status(400).json({ success: false, message: "Montant supérieur au solde du coffre." });
            }
            db.prepare("UPDATE coffres SET solde = solde - ? WHERE id = ?").run(montant, id);
            db.prepare("UPDATE wallets SET balance = balance + ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_key = ?")
                .run(montant, walletKey);

            const ref = `COF-${Date.now().toString().slice(-6)}`;
            db.prepare(`
                INSERT INTO wallet_transactions (
                    reference, wallet_key, type, titre, sous_titre, mode_paiement,
                    montant, frais, montant_net, signe, statut
                )
                VALUES (?, ?, 'COFFRE', 'Retrait coffre', ?, 'Coffre MONIFLOW', ?, 0, ?, '+', 'CONFIRMEE')
            `).run(ref, walletKey, coffre.nom, montant, montant);
        }

        res.json({
            success: true,
            message: action === "deposer" ? "Montant mis dans le coffre !" : "Montant retiré vers votre balance !",
            ...lireEtatWallet(walletKey)
        });
    } catch (error) {
        console.error("Erreur mouvement coffre :", error);
        res.status(500).json({ success: false, message: "Erreur lors de l'opération sur le coffre." });
    }
});

app.post("/api/demandes", (req, res) => {
    try {
        const walletKey = obtenirWalletKey(req);
        const body = req.body || {};
        const montant = Number(body.montant);
        const operateur = OPERATEURS.includes(body.operateur) ? body.operateur : "Wave";
        const motif = nettoyerTexte(body.motif || "", 80);

        if (!Number.isSafeInteger(montant) || montant < MONTANT_MIN || montant > MONTANT_MAX) {
            return res.status(400).json({
                success: false,
                message: "Le montant demandé doit être entre 100 et 2 000 000 FCFA."
            });
        }

        assurerWallet(walletKey);
        const code = `DEM-${Date.now().toString().slice(-6)}`;
        db.prepare(`
            INSERT INTO demandes (code, wallet_key, montant, operateur, motif, statut)
            VALUES (?, ?, ?, ?, ?, 'EN_ATTENTE')
        `).run(code, walletKey, montant, operateur, motif);

        res.status(201).json({
            success: true,
            code,
            message: `Demande ${code} créée (${montant.toLocaleString("fr-FR")} F sur ${operateur}).`,
            ...lireEtatWallet(walletKey)
        });
    } catch (error) {
        console.error("Erreur demande :", error);
        res.status(500).json({ success: false, message: "Impossible de créer la demande." });
    }
});

app.post("/api/demandes/:id/payer", (req, res) => {
    try {
        const walletKey = obtenirWalletKey(req);
        const id = Number(req.params.id);
        const modePaiement = nettoyerTexte((req.body && req.body.mode_paiement) || "Wave", 40);

        if (!Number.isSafeInteger(id) || id <= 0 || !MODES_PAIEMENT.includes(modePaiement)) {
            return res.status(400).json({ success: false, message: "Paramètres invalides." });
        }

        const demande = db.prepare("SELECT * FROM demandes WHERE id = ? AND wallet_key = ?").get(id, walletKey);
        if (!demande) {
            return res.status(404).json({ success: false, message: "Demande introuvable." });
        }

        if (demande.statut === "PAYEE") {
            return res.status(400).json({ success: false, message: "Cette demande est déjà réglée." });
        }

        const wallet = assurerWallet(walletKey);
        if (modePaiement === "Solde MONIFLOW") {
            if (wallet.balance < demande.montant) {
                return res.status(400).json({ success: false, message: "Solde insuffisant pour payer cette demande." });
            }
            db.prepare("UPDATE wallets SET balance = balance - ?, updated_at = CURRENT_TIMESTAMP WHERE wallet_key = ?")
                .run(demande.montant, walletKey);
        }

        db.prepare("UPDATE demandes SET statut = 'PAYEE' WHERE id = ?").run(id);

        db.prepare(`
            INSERT INTO wallet_transactions (
                reference, wallet_key, type, titre, sous_titre, mode_paiement,
                operateur_arrivee, montant, frais, montant_net, signe, statut
            )
            VALUES (?, ?, 'DEMANDE_PAYEE', 'Demande réglée', ?, ?, ?, ?, 0, ?, '-', 'CONFIRMEE')
        `).run(
            demande.code,
            walletKey,
            `${demande.operateur}${demande.motif ? ` • ${demande.motif}` : ""}`,
            modePaiement,
            demande.operateur,
            demande.montant,
            demande.montant
        );

        res.json({
            success: true,
            message: `Demande ${demande.code} réglée via ${modePaiement} !`,
            ...lireEtatWallet(walletKey)
        });
    } catch (error) {
        console.error("Erreur paiement demande :", error);
        res.status(500).json({ success: false, message: "Impossible de régler la demande." });
    }
});

// ==================== SIMULATIONS ====================
app.post("/api/simulations", (req, res) => {
    try {
        const { depart, arrivee, montant, mode = "envoi", note = "" } = req.body || {};
        const somme = Number(montant);
        const modeValide = mode === "reception" ? "reception" : "envoi";
        const noteNettoyee = nettoyerTexte(note, 80);
        const user = lireUtilisateurDepuisRequete(req);

        if (!OPERATEURS.includes(depart) || !OPERATEURS.includes(arrivee)) {
            return res.status(400).json({ success: false, message: "Opérateur invalide." });
        }

        if (depart === arrivee) {
            return res.status(400).json({ success: false, message: "Choisissez deux opérateurs différents." });
        }

        if (!Number.isSafeInteger(somme) || somme < MONTANT_MIN || somme > MONTANT_MAX) {
            return res.status(400).json({
                success: false,
                message: "Le montant doit être compris entre 100 et 2 000 000 FCFA."
            });
        }

        const calcul = calculerSimulation(somme, modeValide);
        const economieEstimee = Math.max(0, Math.round(calcul.montant * TAUX_MARCHE_REFERENCE) - calcul.frais);

        const resultat = db.prepare(`
            INSERT INTO simulations (
                operateur_depart, operateur_arrivee, montant, frais, montant_recu, mode, note, statut, user_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 'SIMULATION', ?)
        `).run(depart, arrivee, calcul.montant, calcul.frais, calcul.montant_recu, modeValide, noteNettoyee, user ? user.id : null);

        const id = Number(resultat.lastInsertRowid);
        const reference = `MF-${String(id).padStart(4, "0")}`;
        db.prepare("UPDATE simulations SET reference = ? WHERE id = ?").run(reference, id);

        const enregistrement = db.prepare("SELECT * FROM simulations WHERE id = ?").get(id);

        res.status(201).json({
            success: true,
            message: "Simulation enregistrée avec succès !",
            id,
            reference,
            operateur_depart: enregistrement.operateur_depart,
            operateur_arrivee: enregistrement.operateur_arrivee,
            montant: enregistrement.montant,
            frais: enregistrement.frais,
            montant_recu: enregistrement.montant_recu,
            mode: enregistrement.mode,
            note: enregistrement.note,
            statut: enregistrement.statut,
            date_creation: enregistrement.date_creation,
            economie_estimee: economieEstimee
        });
    } catch (error) {
        console.error("Erreur de simulation :", error);
        res.status(500).json({ success: false, message: "Erreur interne lors de l'enregistrement." });
    }
});

app.get("/api/simulations", (req, res) => {
    try {
        const recherche = nettoyerTexte(req.query.q || "", 60);
        const operateur = nettoyerTexte(req.query.operateur || "", 30);

        const conditions = [];
        const params = [];

        if (recherche) {
            const motif = `%${recherche}%`;
            conditions.push("(reference LIKE ? OR operateur_depart LIKE ? OR operateur_arrivee LIKE ? OR note LIKE ?)");
            params.push(motif, motif, motif, motif);
        }

        if (operateur && OPERATEURS.includes(operateur)) {
            conditions.push("(operateur_depart = ? OR operateur_arrivee = ?)");
            params.push(operateur, operateur);
        }

        const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

        const simulations = db.prepare(`
            SELECT * FROM simulations
            ${whereClause}
            ORDER BY id DESC
            LIMIT 50
        `).all(...params);

        const statsRow = db.prepare(`
            SELECT
                COUNT(*) AS total_simulations,
                COALESCE(SUM(montant), 0) AS volume_total,
                COALESCE(SUM(frais), 0) AS frais_totaux
            FROM simulations
        `).get();

        const volumeTotal = Number(statsRow.volume_total) || 0;
        const fraisTotaux = Number(statsRow.frais_totaux) || 0;
        const economieTotale = Math.max(0, Math.round(volumeTotal * TAUX_MARCHE_REFERENCE) - fraisTotaux);

        res.json({
            success: true,
            simulations,
            stats: {
                total_simulations: Number(statsRow.total_simulations) || 0,
                volume_total: volumeTotal,
                frais_totaux: fraisTotaux,
                economie_totale: economieTotale
            }
        });
    } catch (error) {
        console.error("Erreur de lecture :", error);
        res.status(500).json({ success: false, message: "Impossible de consulter les simulations." });
    }
});

app.patch("/api/simulations/:id", (req, res) => {
    try {
        const id = Number(req.params.id);
        const statut = nettoyerTexte((req.body && req.body.statut) || "", 20).toUpperCase();

        if (!Number.isSafeInteger(id) || id <= 0 || !STATUTS_VALIDES.includes(statut)) {
            return res.status(400).json({ success: false, message: "Paramètres invalides." });
        }

        const info = db.prepare("UPDATE simulations SET statut = ? WHERE id = ?").run(statut, id);
        if (info.changes === 0) {
            return res.status(404).json({ success: false, message: "Simulation introuvable." });
        }

        const simulation = db.prepare("SELECT * FROM simulations WHERE id = ?").get(id);
        res.json({ success: true, message: "Statut mis à jour.", simulation });
    } catch (error) {
        console.error("Erreur mise à jour statut :", error);
        res.status(500).json({ success: false, message: "Impossible de mettre à jour le statut." });
    }
});

app.delete("/api/simulations/:id", (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({ success: false, message: "Identifiant invalide." });
        }

        const info = db.prepare("DELETE FROM simulations WHERE id = ?").run(id);
        if (info.changes === 0) {
            return res.status(404).json({ success: false, message: "Simulation introuvable." });
        }

        res.json({ success: true, message: "Simulation supprimée." });
    } catch (error) {
        console.error("Erreur de suppression :", error);
        res.status(500).json({ success: false, message: "Impossible de supprimer la simulation." });
    }
});

app.post("/api/contact", (req, res) => {
    try {
        const nom = nettoyerTexte(req.body && req.body.nom, 80);
        const contact = nettoyerTexte(req.body && req.body.contact, 80);
        const sujet = nettoyerTexte(req.body && req.body.sujet, 80) || "Assistance générale";
        const message = nettoyerTexte(req.body && req.body.message, 500);

        if (nom.length < 2 || contact.length < 4 || message.length < 10) {
            return res.status(400).json({
                success: false,
                message: "Veuillez renseigner votre nom, un moyen de contact et un message d'au moins 10 caractères."
            });
        }

        const ticket = `MSG-${Date.now().toString().slice(-6)}`;
        db.prepare(`
            INSERT INTO contact_messages (ticket, nom, contact, sujet, message)
            VALUES (?, ?, ?, ?, ?)
        `).run(ticket, nom, contact, sujet, message);

        res.status(201).json({
            success: true,
            ticket,
            message: `Votre message a bien été enregistré (Ticket ${ticket}).`
        });
    } catch (error) {
        console.error("Erreur contact :", error);
        res.status(500).json({ success: false, message: "Impossible d'enregistrer votre message." });
    }
});

app.use("/api", (req, res) => {
    res.status(404).json({ success: false, message: "Route API introuvable." });
});

app.listen(PORT, "0.0.0.0", () => {
    console.log("--------------------------------");
    console.log("MONIFLOW est démarré !");
    console.log(`PC (local) : http://localhost:${PORT}`);
    console.log(`Admin (privé) : http://localhost:${PORT}/admin`);

    const interfaces = os.networkInterfaces();
    for (const liste of Object.values(interfaces)) {
        for (const iface of liste || []) {
            if (iface.family === "IPv4" && !iface.internal) {
                console.log(`Téléphone (Wi-Fi) : http://${iface.address}:${PORT}`);
            }
        }
    }
    console.log("--------------------------------");
});
