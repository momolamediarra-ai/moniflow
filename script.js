const TAUX_FRAIS = 0.01;
const MONTANT_MIN = 100;
const MONTANT_MAX = 2000000;
const OPERATEURS = ["Wave", "Orange Money", "MTN Money", "Moov Money"];
const TOKEN_STORAGE_KEY = "moniflow_token";

let departOp = "Wave";
let arriveeOp = "Orange Money";
let modeCalcul = "envoi";
let transferPayMode = "Wave";
let rechargePayMode = "Wave";
let authMode = "register";
let balanceMasquee = false;
let afficherToutHistorique = false;
let etatWallet = { balance: 0, coffres: [], demandes: [], transactions: [] };
let dernierRecuTexte = "";
let toastTimer = null;

// Éléments DOM principaux
const bottomTabs = document.querySelectorAll(".bottom-tab");
const tabPanels = document.querySelectorAll(".tab-panel");
const goTabElements = document.querySelectorAll("[data-go-tab]");

const headerAuthDot = document.getElementById("header-auth-dot");
const headerInitials = document.getElementById("header-initials");
const greetingSub = document.getElementById("greeting-sub");
const greetingTitle = document.getElementById("greeting-title");
const walletBalanceHint = document.getElementById("wallet-balance-hint");
const quickOpChips = document.querySelectorAll("[data-quick-op]");
const openNotifBtn = document.getElementById("open-notif-btn");
const notifDot = document.getElementById("notif-dot");

const balanceDisplay = document.getElementById("wallet-balance-display");
const toggleBalanceEye = document.getElementById("toggle-balance-eye");
const openRechargeBtn = document.getElementById("open-recharge-btn");
const toggleAllHistoryBtn = document.getElementById("toggle-all-history");
const walletHistoryList = document.getElementById("wallet-history-list");

// Échange & Paiement
const opTiles = document.querySelectorAll(".op-tile");
const routePreviewPill = document.getElementById("route-preview-pill");
const swapButton = document.getElementById("swap-operators");
const montantInput = document.getElementById("montant");
const montantLabel = document.getElementById("montant-label");
const payPhoneInput = document.getElementById("pay-phone");
const noteInput = document.getElementById("note");
const modeButtons = document.querySelectorAll(".mode-btn");
const transferPayPills = document.querySelectorAll("[data-pay-mode]");
const simulatorForm = document.getElementById("simulator-form");
const payTransferBtn = document.getElementById("pay-transfer-btn");
const simulerBtn = document.getElementById("calculer");

const resultBox = document.getElementById("resultat");
const afficheEnvoye = document.getElementById("affiche-envoye");
const fraisElement = document.getElementById("frais");
const recuElement = document.getElementById("recu");
const messageElement = document.getElementById("message");

// Coffres & Demandes
const createCoffreForm = document.getElementById("create-coffre-form");
const coffresList = document.getElementById("coffres-list");
const createDemandeForm = document.getElementById("create-demande-form");
const demandesList = document.getElementById("demandes-list");

// Modales
const rechargeModal = document.getElementById("recharge-modal");
const rechargeForm = document.getElementById("recharge-form");
const closeRechargeModalBtn = document.getElementById("close-recharge-modal");
const rechargePills = document.querySelectorAll("[data-recharge-mode]");
const rechargeMontantInput = document.getElementById("recharge-montant");
const rechargePhoneInput = document.getElementById("recharge-telephone");

const receiptModal = document.getElementById("receipt-modal");
const modalRef = document.getElementById("modal-ref");
const modalDetails = document.getElementById("modal-details");
const modalCopyBtn = document.getElementById("modal-copy");
const modalCloseBtn = document.getElementById("modal-close");

const notifModal = document.getElementById("notif-modal");
const closeNotifModalBtn = document.getElementById("close-notif-modal");
const notifList = document.getElementById("notif-list");

// Auth & Contact
const authGuestView = document.getElementById("auth-guest-view");
const authProfileView = document.getElementById("auth-profile-view");
const googleOpenBtn = document.getElementById("google-open-btn");
const googleCancelBtn = document.getElementById("google-cancel-btn");
const googleAuthForm = document.getElementById("google-auth-form");
const authTabButtons = document.querySelectorAll(".auth-tab-btn");
const registerIdentityFields = document.getElementById("register-identity-fields");
const registerExtraFields = document.getElementById("register-extra-fields");
const registerEmailField = document.getElementById("register-email-field");
const registerCguRow = document.getElementById("register-cgu-row");
const authCguCheckbox = document.getElementById("auth-cgu");
const phoneAuthForm = document.getElementById("phone-auth-form");
const phoneAuthSubmit = document.getElementById("phone-auth-submit");
const authFeedback = document.getElementById("auth-feedback");
const profileAvatar = document.getElementById("profile-avatar");
const profileFullname = document.getElementById("profile-fullname");
const profileProvider = document.getElementById("profile-provider");
const profileEditForm = document.getElementById("profile-edit-form");
const profileFeedback = document.getElementById("profile-feedback");
const logoutBtn = document.getElementById("logout-btn");

const contactForm = document.getElementById("contact-form");
const contactFeedback = document.getElementById("contact-feedback");
const toastElement = document.getElementById("toast");

// Légal
const legalModal = document.getElementById("legal-modal");
const legalModalTitle = document.getElementById("legal-modal-title");
const legalModalBody = document.getElementById("legal-modal-body");
const closeLegalModalBtn = document.getElementById("close-legal-modal");
const okLegalModalBtn = document.getElementById("ok-legal-modal");
const openLegalButtons = document.querySelectorAll("[data-open-legal]");

function formaterF(valeur) {
    return Number(valeur || 0).toLocaleString("fr-FR") + " F";
}

function formaterDateCourte(isoDate) {
    if (!isoDate) return "Aujourd'hui";
    const d = new Date(isoDate.replace(" ", "T") + (isoDate.includes("Z") ? "" : "Z"));
    if (Number.isNaN(d.getTime())) return "Récemment";
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function afficherToast(texte) {
    toastElement.textContent = texte;
    toastElement.classList.add("visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastElement.classList.remove("visible");
    }, 3000);
}

function lireToken() {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || "";
}

function enregistrerToken(token) {
    if (token) {
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
}

function entetesAvecAuth(extra = {}) {
    const token = lireToken();
    return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function activerOnglet(nomOnglet) {
    tabPanels.forEach((panel) => {
        panel.classList.toggle("active", panel.dataset.tab === nomOnglet);
    });
    bottomTabs.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tabTarget === nomOnglet);
    });

    if (window.innerWidth <= 768) {
        window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
        const cible = document.getElementById(nomOnglet);
        if (cible) cible.scrollIntoView({ behavior: "smooth" });
    }
}

async function copierTexte(texte) {
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(texte);
        } else {
            const area = document.createElement("textarea");
            area.value = texte;
            document.body.appendChild(area);
            area.select();
            document.execCommand("copy");
            area.remove();
        }
        afficherToast("Copié dans le presse-papiers !");
    } catch {
        afficherToast("Copie impossible sur ce navigateur.");
    }
}

// ==================== WALLET & RENDU ====================
function afficherBalance() {
    balanceDisplay.textContent = balanceMasquee
        ? "•••• F"
        : formaterF(etatWallet.balance);
    if (walletBalanceHint) {
        walletBalanceHint.textContent = balanceMasquee
            ? "Solde : •••• F"
            : `Solde : ${formaterF(etatWallet.balance)}`;
    }
}

function iconeTransaction(type) {
    if (type === "RECHARGEMENT") return "＋";
    if (type === "COFFRE") return "🏦";
    if (type === "DEMANDE_PAYEE") return "🤝";
    return "↗";
}

function rendreHistoriqueWallet() {
    walletHistoryList.innerHTML = "";
    const txs = etatWallet.transactions || [];

    if (txs.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-card";
        empty.textContent =
            "Aucune opération pour le moment. Appuyez sur « + Recharger » ou « Transférer de l'argent » pour commencer.";
        walletHistoryList.appendChild(empty);
        return;
    }

    const liste = afficherToutHistorique ? txs : txs.slice(0, 5);
    toggleAllHistoryBtn.textContent = afficherToutHistorique ? "Réduire" : "Tout afficher";

    liste.forEach((tx) => {
        const item = document.createElement("div");
        item.className = "wallet-tx-item";

        const left = document.createElement("div");
        left.className = "wallet-tx-left";

        const ico = document.createElement("div");
        ico.className = "wallet-tx-icon";
        ico.textContent = iconeTransaction(tx.type);

        const info = document.createElement("div");
        info.className = "wallet-tx-info";
        const title = document.createElement("strong");
        title.textContent = tx.titre;
        const sub = document.createElement("small");
        sub.textContent = tx.sous_titre || tx.mode_paiement;
        info.append(title, sub);

        left.append(ico, info);

        const right = document.createElement("div");
        right.className = "wallet-tx-right";

        const amt = document.createElement("span");
        const estPlus = tx.signe === "+";
        amt.className = `wallet-tx-amount ${estPlus ? "plus" : "minus"}`;
        amt.textContent = `${tx.signe}${formaterF(tx.montant)}`;

        const date = document.createElement("span");
        date.className = "wallet-tx-date";
        date.textContent = formaterDateCourte(tx.date_creation);

        right.append(amt, date);
        item.append(left, right);
        item.addEventListener("click", () => {
            const lignes = [
                ["Type", tx.titre],
                ["Mode de paiement", tx.mode_paiement],
                ["Montant", `${tx.signe}${formaterF(tx.montant)}`],
                ["Frais", formaterF(tx.frais || 0)],
                ["Statut", tx.statut || "CONFIRMEE"]
            ];
            if (tx.numero_telephone) lignes.push(["Numéro", tx.numero_telephone]);
            ouvrirModaleRecu(
                tx.titre,
                tx.reference,
                lignes,
                `MONIFLOW (${tx.reference}) : ${tx.titre} | ${tx.signe}${formaterF(tx.montant)} | Paiement : ${tx.mode_paiement}`
            );
        });
        walletHistoryList.appendChild(item);
    });
}

function rendreCoffres() {
    coffresList.innerHTML = "";
    const coffres = etatWallet.coffres || [];

    if (coffres.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-card";
        empty.textContent = "Aucun coffre créé. Créez votre premier coffre ci-dessus.";
        coffresList.appendChild(empty);
        return;
    }

    coffres.forEach((c) => {
        const card = document.createElement("article");
        card.className = "vault-card";

        const top = document.createElement("div");
        top.className = "vault-top";
        const name = document.createElement("strong");
        name.textContent = c.nom;
        const bal = document.createElement("span");
        bal.className = "vault-balance";
        bal.textContent = formaterF(c.solde);
        top.append(name, bal);

        card.appendChild(top);

        if (c.objectif > 0) {
            const pct = Math.min(100, Math.round((c.solde / c.objectif) * 100));
            const meta = document.createElement("small");
            meta.className = "hint";
            meta.textContent = `Objectif : ${formaterF(c.objectif)}`;
            const bar = document.createElement("div");
            bar.className = "vault-bar";
            const fill = document.createElement("div");
            fill.className = "vault-bar-fill";
            fill.style.width = `${pct}%`;
            bar.appendChild(fill);
            card.append(meta, bar);
        }

        const inputRow = document.createElement("div");
        inputRow.className = "field-group";
        const input = document.createElement("input");
        input.type = "number";
        input.min = "100";
        input.max = "2000000";
        input.step = "1";
        input.inputMode = "numeric";
        input.placeholder = "Montant (ex : 500)";
        inputRow.appendChild(input);

        const actions = document.createElement("div");
        actions.className = "vault-actions";

        const btnDep = document.createElement("button");
        btnDep.type = "button";
        btnDep.className = "small-pill-btn primary";
        btnDep.textContent = "+ Déposer";
        btnDep.addEventListener("click", () => mouvementCoffre(c.id, "deposer", input.value));

        const btnRet = document.createElement("button");
        btnRet.type = "button";
        btnRet.className = "small-pill-btn";
        btnRet.textContent = "− Retirer";
        btnRet.addEventListener("click", () => mouvementCoffre(c.id, "retirer", input.value));

        actions.append(btnDep, btnRet);
        card.append(inputRow, actions);
        coffresList.appendChild(card);
    });
}

function rendreDemandes() {
    demandesList.innerHTML = "";
    const demandes = etatWallet.demandes || [];

    if (demandes.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-card";
        empty.textContent = "Aucune demande de transfert pour le moment.";
        demandesList.appendChild(empty);
        return;
    }

    demandes.forEach((d) => {
        const card = document.createElement("article");
        card.className = "vault-card";

        const top = document.createElement("div");
        top.className = "vault-top";
        const titre = document.createElement("strong");
        titre.textContent = `${d.code} • ${d.operateur}`;
        const montant = document.createElement("span");
        montant.className = "vault-balance";
        montant.textContent = formaterF(d.montant);
        top.append(titre, montant);

        const meta = document.createElement("small");
        meta.className = "hint";
        meta.textContent =
            (d.statut === "PAYEE" ? "Réglée" : "En attente") +
            (d.motif ? ` • ${d.motif}` : "");

        card.append(top, meta);

        const actions = document.createElement("div");
        actions.className = "vault-actions";

        const btnCopy = document.createElement("button");
        btnCopy.type = "button";
        btnCopy.className = "small-pill-btn";
        btnCopy.textContent = "Copier demande";
        btnCopy.addEventListener("click", () => {
            copierTexte(
                `Demande MONIFLOW (${d.code}) : Merci de m'envoyer ${formaterF(d.montant)} sur ${d.operateur}${d.motif ? ` (${d.motif})` : ""}.`
            );
        });
        actions.appendChild(btnCopy);

        if (d.statut !== "PAYEE") {
            const selectMode = document.createElement("select");
            selectMode.style.maxWidth = "155px";
            ["Wave", "Orange Money", "MTN Money", "Moov Money", "Solde MONIFLOW", "EasyChange Pay"].forEach((m) => {
                const opt = document.createElement("option");
                opt.value = m;
                opt.textContent = m;
                selectMode.appendChild(opt);
            });

            const btnPayer = document.createElement("button");
            btnPayer.type = "button";
            btnPayer.className = "small-pill-btn primary";
            btnPayer.textContent = "Payer";
            btnPayer.addEventListener("click", () => payerDemande(d.id, selectMode.value));

            actions.append(selectMode, btnPayer);
        }

        card.appendChild(actions);
        demandesList.appendChild(card);
    });
}

function appliquerEtatWallet(data) {
    etatWallet = {
        balance: Number(data.balance) || 0,
        coffres: data.coffres || [],
        demandes: data.demandes || [],
        transactions: data.transactions || []
    };
    afficherBalance();
    rendreHistoriqueWallet();
    rendreCoffres();
    rendreDemandes();
    notifDot.hidden = etatWallet.transactions.length === 0 && etatWallet.demandes.length === 0;
}

async function chargerWallet() {
    try {
        const res = await fetch("/api/wallet", { headers: entetesAvecAuth() });
        const data = await res.json();
        if (res.ok && data.success) {
            appliquerEtatWallet(data);
        }
    } catch {
        // Hors ligne
    }
}

// ==================== RECHARGER ====================
openRechargeBtn.addEventListener("click", () => {
    rechargeModal.hidden = false;
});

closeRechargeModalBtn.addEventListener("click", () => {
    rechargeModal.hidden = true;
});

rechargeModal.addEventListener("click", (event) => {
    if (event.target === rechargeModal) rechargeModal.hidden = true;
});

rechargePills.forEach((pill) => {
    pill.addEventListener("click", () => {
        rechargePayMode = pill.dataset.rechargeMode;
        rechargePills.forEach((p) => p.classList.toggle("selected", p === pill));
    });
});

rechargeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const montant = Number(rechargeMontantInput.value.trim());
    const telephone = rechargePhoneInput.value.trim();

    if (!Number.isInteger(montant) || montant < MONTANT_MIN || montant > MONTANT_MAX) {
        afficherToast("Montant invalide (100 F à 2 000 000 F).");
        return;
    }

    if (telephone.length < 8) {
        afficherToast("Saisissez votre numéro de téléphone.");
        return;
    }

    try {
        const res = await fetch("/api/wallet/recharger", {
            method: "POST",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({
                montant,
                mode_paiement: rechargePayMode,
                telephone
            })
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
            afficherToast(data.message || "Rechargement refusé.");
            return;
        }

        appliquerEtatWallet(data);
        rechargeModal.hidden = true;
        rechargeMontantInput.value = "";
        afficherToast(data.message);
    } catch {
        afficherToast("Serveur indisponible.");
    }
});

// ==================== ÉCHANGE & PAIEMENT ====================
function synchroniserTuilesOperateurs() {
    opTiles.forEach((tile) => {
        const role = tile.dataset.role;
        const op = tile.dataset.operator;
        const actif =
            (role === "depart" && op === departOp) ||
            (role === "arrivee" && op === arriveeOp);
        tile.classList.toggle("selected", actif);
        tile.setAttribute("aria-pressed", String(actif));
    });
    routePreviewPill.textContent = `${departOp} ➔ ${arriveeOp}`;
}

function selectionnerOperateur(role, op) {
    if (role === "depart") {
        if (op === arriveeOp) arriveeOp = departOp;
        departOp = op;
    } else {
        if (op === departOp) departOp = arriveeOp;
        arriveeOp = op;
    }
    if (departOp === arriveeOp) {
        arriveeOp = OPERATEURS.find((item) => item !== departOp) || "Orange Money";
    }
    synchroniserTuilesOperateurs();
    validerEtAfficherApercu();
}

function calculerApercu(somme, mode) {
    if (mode === "reception") {
        const envoye = Math.round(somme / (1 - TAUX_FRAIS));
        const frais = envoye - somme;
        return { envoye, frais, recu: somme };
    }
    const frais = Math.round(somme * TAUX_FRAIS);
    return { envoye: somme, frais, recu: somme - frais };
}

function validerEtAfficherApercu() {
    const brut = montantInput.value.trim();
    const somme = Number(brut);

    if (
        brut === "" ||
        !Number.isFinite(somme) ||
        !Number.isInteger(somme) ||
        somme < MONTANT_MIN ||
        somme > MONTANT_MAX
    ) {
        resultBox.classList.add("error-state");
        afficheEnvoye.textContent = "0 F";
        fraisElement.textContent = "0 F";
        recuElement.textContent = "0 F";
        messageElement.textContent = "Entrez un montant entier entre 100 F et 2 000 000 F.";
        return null;
    }

    resultBox.classList.remove("error-state");
    const calcul = calculerApercu(somme, modeCalcul);
    afficheEnvoye.textContent = formaterF(calcul.envoye);
    fraisElement.textContent = formaterF(calcul.frais);
    recuElement.textContent = formaterF(calcul.recu);
    messageElement.textContent = `${departOp} ➔ ${arriveeOp} • Paiement via ${transferPayMode}.`;

    return { ...calcul, somme };
}

function ouvrirModaleRecu(titre, ref, lignes, recapTexte) {
    document.getElementById("modal-title").textContent = titre;
    modalRef.textContent = `Référence : ${ref}`;
    modalDetails.innerHTML = "";

    lignes.forEach(([cle, val]) => {
        const row = document.createElement("div");
        row.className = "modal-line";
        const span = document.createElement("span");
        span.textContent = cle;
        const strong = document.createElement("strong");
        strong.textContent = val;
        row.append(span, strong);
        modalDetails.appendChild(row);
    });

    dernierRecuTexte = recapTexte;
    receiptModal.hidden = false;
}

opTiles.forEach((tile) => {
    tile.addEventListener("click", () => {
        selectionnerOperateur(tile.dataset.role, tile.dataset.operator);
    });
});

swapButton.addEventListener("click", () => {
    const temp = departOp;
    departOp = arriveeOp;
    arriveeOp = temp;
    synchroniserTuilesOperateurs();
    validerEtAfficherApercu();
});

modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        modeCalcul = btn.dataset.mode;
        modeButtons.forEach((b) => {
            const actif = b === btn;
            b.classList.toggle("active", actif);
            b.setAttribute("aria-selected", String(actif));
        });
        montantLabel.textContent =
            modeCalcul === "reception"
                ? "3. Montant net reçu souhaité (FCFA)"
                : "3. Montant à envoyer (FCFA)";
        validerEtAfficherApercu();
    });
});

transferPayPills.forEach((pill) => {
    pill.addEventListener("click", () => {
        transferPayMode = pill.dataset.payMode;
        transferPayPills.forEach((p) => {
            const actif = p === pill;
            p.classList.toggle("selected", actif);
            p.setAttribute("aria-pressed", String(actif));
        });
        validerEtAfficherApercu();
    });
});

montantInput.addEventListener("input", validerEtAfficherApercu);

payTransferBtn.addEventListener("click", async () => {
    const apercu = validerEtAfficherApercu();
    if (!apercu) return;

    const telephone = payPhoneInput.value.trim();
    if (transferPayMode !== "Solde MONIFLOW" && telephone.length < 8) {
        afficherToast("Saisissez le numéro de téléphone pour ce mode de paiement.");
        payPhoneInput.focus();
        return;
    }

    payTransferBtn.disabled = true;
    payTransferBtn.textContent = "Paiement...";

    try {
        const res = await fetch("/api/wallet/transfert", {
            method: "POST",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({
                depart: departOp,
                arrivee: arriveeOp,
                montant: apercu.somme,
                mode: modeCalcul,
                mode_paiement: transferPayMode,
                telephone,
                note: noteInput.value.trim()
            })
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
            resultBox.classList.add("error-state");
            messageElement.textContent = data.message || "Paiement refusé.";
            afficherToast(data.message || "Paiement refusé.");
            return;
        }

        appliquerEtatWallet(data);
        const tx = data.transaction;
        const lignes = [
            ["Trajet", `${tx.operateur_depart} ➔ ${tx.operateur_arrivee}`],
            ["Mode de paiement", tx.mode_paiement],
            ["Montant envoyé", formaterF(tx.montant)],
            ["Frais de service", formaterF(tx.frais)],
            ["Net reçu", formaterF(tx.montant_recu)]
        ];
        ouvrirModaleRecu(
            "Paiement validé !",
            tx.reference,
            lignes,
            `MONIFLOW (${tx.reference}) : ${tx.operateur_depart} ➔ ${tx.operateur_arrivee} | Payé par ${tx.mode_paiement} | Envoyé : ${formaterF(tx.montant)} | Frais : ${formaterF(tx.frais)} | Reçu : ${formaterF(tx.montant_recu)}`
        );
    } catch {
        afficherToast("Serveur indisponible.");
    } finally {
        payTransferBtn.disabled = false;
        payTransferBtn.textContent = "Payer et valider";
    }
});

simulatorForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const apercu = validerEtAfficherApercu();
    if (!apercu) return;

    simulerBtn.disabled = true;
    try {
        const res = await fetch("/api/simulations", {
            method: "POST",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({
                depart: departOp,
                arrivee: arriveeOp,
                montant: apercu.somme,
                mode: modeCalcul,
                note: noteInput.value.trim()
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            afficherToast(data.message || "Erreur.");
            return;
        }
        ouvrirModaleRecu(
            "Simulation enregistrée !",
            data.reference,
            [
                ["Trajet", `${data.operateur_depart} ➔ ${data.operateur_arrivee}`],
                ["Montant envoyé", formaterF(data.montant)],
                ["Frais de service", formaterF(data.frais)],
                ["Net reçu", formaterF(data.montant_recu)]
            ],
            `Simulation MONIFLOW (${data.reference}) : ${data.operateur_depart} ➔ ${data.operateur_arrivee} | Envoyé : ${formaterF(data.montant)} | Frais : ${formaterF(data.frais)} | Reçu : ${formaterF(data.montant_recu)}`
        );
    } catch {
        afficherToast("Serveur indisponible.");
    } finally {
        simulerBtn.disabled = false;
    }
});

// ==================== COFFRES & DEMANDES ====================
createCoffreForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const nom = document.getElementById("coffre-nom").value.trim();
    const objectif = Number(document.getElementById("coffre-objectif").value || 0);

    try {
        const res = await fetch("/api/coffres", {
            method: "POST",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({ nom, objectif })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            afficherToast(data.message || "Impossible de créer le coffre.");
            return;
        }
        createCoffreForm.reset();
        appliquerEtatWallet(data);
        afficherToast(data.message);
    } catch {
        afficherToast("Serveur indisponible.");
    }
});

async function mouvementCoffre(id, action, montantStr) {
    const montant = Number(String(montantStr || "").trim());
    if (!Number.isInteger(montant) || montant < MONTANT_MIN || montant > MONTANT_MAX) {
        afficherToast("Entrez un montant valide (100 F à 2 000 000 F).");
        return;
    }

    try {
        const res = await fetch(`/api/coffres/${id}/mouvement`, {
            method: "POST",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({ action, montant })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            afficherToast(data.message || "Opération impossible.");
            return;
        }
        appliquerEtatWallet(data);
        afficherToast(data.message);
    } catch {
        afficherToast("Serveur indisponible.");
    }
}

createDemandeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const montant = Number(document.getElementById("demande-montant").value.trim());
    const operateur = document.getElementById("demande-operateur").value;
    const motif = document.getElementById("demande-motif").value.trim();

    try {
        const res = await fetch("/api/demandes", {
            method: "POST",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({ montant, operateur, motif })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            afficherToast(data.message || "Impossible de créer la demande.");
            return;
        }
        createDemandeForm.reset();
        appliquerEtatWallet(data);
        afficherToast(data.message);
    } catch {
        afficherToast("Serveur indisponible.");
    }
});

async function payerDemande(id, modePaiement) {
    try {
        const res = await fetch(`/api/demandes/${id}/payer`, {
            method: "POST",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({ mode_paiement: modePaiement })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            afficherToast(data.message || "Paiement impossible.");
            return;
        }
        appliquerEtatWallet(data);
        afficherToast(data.message);
    } catch {
        afficherToast("Serveur indisponible.");
    }
}

// ==================== AUTHENTIFICATION ====================
function appliquerSessionUI(user) {
    if (!user) {
        headerAuthDot.classList.remove("online");
        headerInitials.textContent = "Connexion";
        greetingSub.textContent = "Bienvenue sur votre espace";
        greetingTitle.textContent = "Mon Portefeuille";
        authGuestView.hidden = false;
        authProfileView.hidden = true;
        return;
    }

    const initiales = ((user.prenom?.[0] || "") + (user.nom?.[0] || "")).toUpperCase() || "MF";
    headerAuthDot.classList.add("online");
    headerInitials.textContent = `${user.prenom} ${user.nom}`;
    greetingSub.textContent = "Ravi de vous revoir";
    greetingTitle.textContent = `Bonjour, ${user.prenom}`;

    authGuestView.hidden = true;
    authProfileView.hidden = false;
    profileAvatar.textContent = initiales;
    profileFullname.textContent = `${user.prenom} ${user.nom}`;
    profileProvider.textContent =
        user.provider === "google" ? "Connecté via Google" : "Connecté par Téléphone";

    document.getElementById("prof-nom").value = user.nom || "";
    document.getElementById("prof-prenom").value = user.prenom || "";
    document.getElementById("prof-telephone").value = user.telephone || "";
    document.getElementById("prof-email").value = user.email || "";
    document.getElementById("prof-operateur").value = user.operateur_prefere || "Wave";

    if (user.telephone) {
        if (!payPhoneInput.value) payPhoneInput.value = user.telephone;
        if (!rechargePhoneInput.value) rechargePhoneInput.value = user.telephone;
    }
    if (user.operateur_prefere && OPERATEURS.includes(user.operateur_prefere)) {
        selectionnerOperateur("depart", user.operateur_prefere);
    }
}

async function verifierSession() {
    const token = lireToken();
    if (!token) {
        appliquerSessionUI(null);
        await chargerWallet();
        return;
    }

    try {
        const res = await fetch("/api/auth/me", { headers: entetesAvecAuth() });
        if (!res.ok) {
            enregistrerToken("");
            appliquerSessionUI(null);
        } else {
            const data = await res.json();
            appliquerSessionUI(data.user);
        }
    } catch {
        appliquerSessionUI(null);
    }
    await chargerWallet();
}

googleOpenBtn.addEventListener("click", () => {
    googleAuthForm.hidden = !googleAuthForm.hidden;
});
googleCancelBtn.addEventListener("click", () => {
    googleAuthForm.hidden = true;
});

googleAuthForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    authFeedback.textContent = "";

    try {
        const res = await fetch("/api/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                nom: document.getElementById("g-nom").value.trim(),
                prenom: document.getElementById("g-prenom").value.trim(),
                email: document.getElementById("g-email").value.trim(),
                telephone: document.getElementById("g-telephone").value.trim()
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            authFeedback.className = "contact-feedback error";
            authFeedback.textContent = data.message || "Erreur Google.";
            return;
        }
        enregistrerToken(data.token);
        googleAuthForm.hidden = true;
        googleAuthForm.reset();
        appliquerSessionUI(data.user);
        await chargerWallet();
        afficherToast(data.message);
    } catch {
        authFeedback.className = "contact-feedback error";
        authFeedback.textContent = "Serveur indisponible.";
    }
});

authTabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
        authMode = btn.dataset.authMode;
        authTabButtons.forEach((b) => b.classList.toggle("active", b === btn));
        const estInscription = authMode === "register";
        registerIdentityFields.hidden = !estInscription;
        registerExtraFields.hidden = !estInscription;
        registerEmailField.hidden = !estInscription;
        registerCguRow.hidden = !estInscription;
        phoneAuthSubmit.textContent = estInscription ? "Créer mon compte" : "Se connecter";
        authFeedback.textContent = "";
    });
});

phoneAuthForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    authFeedback.className = "contact-feedback";
    authFeedback.textContent = "Connexion...";

    try {
        const res = await fetch("/api/auth/telephone", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: authMode,
                nom: document.getElementById("auth-nom").value.trim(),
                prenom: document.getElementById("auth-prenom").value.trim(),
                telephone: document.getElementById("auth-telephone").value.trim(),
                operateur_prefere: document.getElementById("auth-operateur").value,
                email: document.getElementById("auth-email").value.trim(),
                mot_de_passe: document.getElementById("auth-password").value,
                accept_cgu: authCguCheckbox.checked
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            authFeedback.className = "contact-feedback error";
            authFeedback.textContent = data.message || "Erreur de connexion.";
            return;
        }
        enregistrerToken(data.token);
        phoneAuthForm.reset();
        authFeedback.textContent = "";
        appliquerSessionUI(data.user);
        await chargerWallet();
        afficherToast(data.message);
    } catch {
        authFeedback.className = "contact-feedback error";
        authFeedback.textContent = "Serveur indisponible.";
    }
});

profileEditForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
        const res = await fetch("/api/auth/me", {
            method: "PATCH",
            headers: entetesAvecAuth({ "Content-Type": "application/json" }),
            body: JSON.stringify({
                nom: document.getElementById("prof-nom").value.trim(),
                prenom: document.getElementById("prof-prenom").value.trim(),
                telephone: document.getElementById("prof-telephone").value.trim(),
                operateur_prefere: document.getElementById("prof-operateur").value,
                email: document.getElementById("prof-email").value.trim()
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            profileFeedback.className = "contact-feedback error";
            profileFeedback.textContent = data.message || "Erreur.";
            return;
        }
        appliquerSessionUI(data.user);
        profileFeedback.className = "contact-feedback success";
        profileFeedback.textContent = data.message;
        afficherToast("Profil mis à jour !");
    } catch {
        profileFeedback.className = "contact-feedback error";
        profileFeedback.textContent = "Serveur indisponible.";
    }
});

logoutBtn.addEventListener("click", async () => {
    enregistrerToken("");
    appliquerSessionUI(null);
    await chargerWallet();
    afficherToast("Déconnecté.");
});

// ==================== UI DIVERSE & NAVIGATION ====================
toggleBalanceEye.addEventListener("click", () => {
    balanceMasquee = !balanceMasquee;
    toggleBalanceEye.setAttribute("aria-pressed", String(balanceMasquee));
    afficherBalance();
});

toggleAllHistoryBtn.addEventListener("click", () => {
    afficherToutHistorique = !afficherToutHistorique;
    rendreHistoriqueWallet();
});

bottomTabs.forEach((btn) => {
    btn.addEventListener("click", () => activerOnglet(btn.dataset.tabTarget));
});

goTabElements.forEach((el) => {
    el.addEventListener("click", (event) => {
        if (el.tagName === "A") event.preventDefault();
        activerOnglet(el.dataset.goTab);
    });
});

modalCopyBtn.addEventListener("click", () => {
    if (dernierRecuTexte) copierTexte(dernierRecuTexte);
});
modalCloseBtn.addEventListener("click", () => {
    receiptModal.hidden = true;
});
receiptModal.addEventListener("click", (event) => {
    if (event.target === receiptModal) receiptModal.hidden = true;
});

openNotifBtn.addEventListener("click", () => {
    notifList.innerHTML = "";
    const txs = (etatWallet.transactions || []).slice(0, 6);
    if (txs.length === 0) {
        const p = document.createElement("div");
        p.className = "empty-card";
        p.textContent = "Aucune notification pour le moment.";
        notifList.appendChild(p);
    } else {
        txs.forEach((tx) => {
            const row = document.createElement("div");
            row.className = "modal-line";
            const left = document.createElement("span");
            left.textContent = `${tx.titre} (${tx.mode_paiement})`;
            const right = document.createElement("strong");
            right.textContent = `${tx.signe}${formaterF(tx.montant)}`;
            row.append(left, right);
            notifList.appendChild(row);
        });
    }
    notifModal.hidden = false;
});

closeNotifModalBtn.addEventListener("click", () => {
    notifModal.hidden = true;
});
notifModal.addEventListener("click", (event) => {
    if (event.target === notifModal) notifModal.hidden = true;
});

contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    contactFeedback.textContent = "Envoi...";
    try {
        const res = await fetch("/api/contact", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                nom: document.getElementById("contact-nom").value.trim(),
                contact: document.getElementById("contact-info").value.trim(),
                sujet: document.getElementById("contact-sujet").value,
                message: document.getElementById("contact-message").value.trim()
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            contactFeedback.className = "contact-feedback error";
            contactFeedback.textContent = data.message || "Erreur.";
            return;
        }
        contactFeedback.className = "contact-feedback success";
        contactFeedback.textContent = data.message;
        contactForm.reset();
        afficherToast(`Message envoyé (${data.ticket})`);
    } catch {
        contactFeedback.className = "contact-feedback error";
        contactFeedback.textContent = "Serveur indisponible.";
    }
});

quickOpChips.forEach((chip) => {
    chip.addEventListener("click", () => {
        const op = chip.dataset.quickOp;
        if (op && OPERATEURS.includes(op)) {
            selectionnerOperateur("depart", op);
            activerOnglet("echanger");
        }
    });
});

// ==================== LÉGAL ====================
function ouvrirModaleLegale(type) {
    legalModalBody.innerHTML = "";
    const paragraphes =
        type === "privacy"
            ? [
                  "MONIFLOW collecte uniquement les informations utiles à votre compte et au suivi de vos opérations : nom, prénom, numéro de téléphone, email optionnel et historique de portefeuille.",
                  "Vos mots de passe sont hachés sur le serveur. Aucune donnée n'est vendue ni cédée à des tiers.",
                  "Vous pouvez modifier vos informations à tout moment dans la section Compte ou contacter le support pour toute demande."
              ]
            : [
                  "1. Objet : MONIFLOW propose des outils de portefeuille, de coffres, de demandes et de transferts entre Wave, Orange Money, MTN Money et Moov Money.",
                  "2. Limites & Frais : Les montants pris en charge vont de 100 F à 2 000 000 F. Les frais exacts en FCFA sont toujours affichés avant validation.",
                  "3. Responsabilité & Sécurité : Vérifiez toujours le numéro destinataire avant de valider. Ne partagez jamais votre code secret Mobile Money ni vos codes OTP."
              ];

    legalModalTitle.textContent =
        type === "privacy"
            ? "Politique de Confidentialité"
            : "Conditions Générales d'Utilisation";

    paragraphes.forEach((texte) => {
        const p = document.createElement("p");
        p.textContent = texte;
        legalModalBody.appendChild(p);
    });

    legalModal.hidden = false;
}

openLegalButtons.forEach((btn) => {
    btn.addEventListener("click", () => ouvrirModaleLegale(btn.dataset.openLegal));
});
closeLegalModalBtn.addEventListener("click", () => {
    legalModal.hidden = true;
});
okLegalModalBtn.addEventListener("click", () => {
    legalModal.hidden = true;
});
legalModal.addEventListener("click", (event) => {
    if (event.target === legalModal) legalModal.hidden = true;
});

// Initialisation
synchroniserTuilesOperateurs();
validerEtAfficherApercu();
verifierSession();
