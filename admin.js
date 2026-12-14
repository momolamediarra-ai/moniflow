const ADMIN_TOKEN_KEY = "moniflow_admin_token";

const loginView = document.getElementById("admin-login-view");
const dashboardView = document.getElementById("admin-dashboard-view");
const loginForm = document.getElementById("admin-login-form");
const loginFeedback = document.getElementById("admin-login-feedback");
const logoutBtn = document.getElementById("admin-logout-btn");
const refreshBtn = document.getElementById("admin-refresh-btn");

const adminTabs = document.querySelectorAll(".admin-tab");
const adminPanels = document.querySelectorAll(".admin-panel");

const txList = document.getElementById("admin-tx-list");
const usersList = document.getElementById("admin-users-list");
const messagesList = document.getElementById("admin-messages-list");

const apiProviderForm = document.getElementById("api-provider-form");
const apiProvidersStatus = document.getElementById("api-providers-status");
const apiProviderSelect = document.getElementById("api-provider-select");
const apiModeSelect = document.getElementById("api-mode-select");
const apiMerchantInput = document.getElementById("api-merchant-id");
const apiPublicKeyInput = document.getElementById("api-public-key");
const apiSecretKeyInput = document.getElementById("api-secret-key");
const apiCallbackInput = document.getElementById("api-callback-url");
const apiProviderActive = document.getElementById("api-provider-active");
const apiProviderFeedback = document.getElementById("api-provider-feedback");
const webhookUrlCode = document.getElementById("webhook-url-code");
const copyWebhookBtn = document.getElementById("copy-webhook-btn");

const toastElement = document.getElementById("toast");
let passerellesCache = [];
let toastTimer = null;

function formaterF(valeur) {
    return Number(valeur || 0).toLocaleString("fr-FR") + " F";
}

function afficherToast(texte) {
    toastElement.textContent = texte;
    toastElement.classList.add("visible");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastElement.classList.remove("visible"), 3000);
}

function getToken() {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || "";
}

function setToken(token) {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
}

function adminHeaders(extra = {}) {
    const token = getToken();
    return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function activerOngletAdmin(nom) {
    adminTabs.forEach((b) => b.classList.toggle("active", b.dataset.adminTab === nom));
    adminPanels.forEach((p) => {
        p.hidden = p.dataset.adminPanel !== nom;
    });
}

adminTabs.forEach((btn) => {
    btn.addEventListener("click", () => activerOngletAdmin(btn.dataset.adminTab));
});

function remplirFormulairePasserelle(nom) {
    const prov = passerellesCache.find((p) => p.provider_name === nom);
    if (!prov) return;
    apiProviderSelect.value = prov.provider_name;
    apiModeSelect.value = prov.mode || "SANDBOX";
    apiMerchantInput.value = prov.merchant_id || "";
    apiPublicKeyInput.value = "";
    apiPublicKeyInput.placeholder = prov.api_key_masked ? `Actuelle : ${prov.api_key_masked}` : "Ex : pk_live_...";
    apiSecretKeyInput.value = "";
    apiCallbackInput.value = prov.callback_url || "";
    apiProviderActive.checked = Boolean(prov.actif);
}

function rendrePasserellesAPI() {
    apiProvidersStatus.innerHTML = "";
    passerellesCache.forEach((p) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "provider-badge-card";

        const info = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = p.provider_name;
        const sub = document.createElement("small");
        sub.textContent = p.api_key_masked ? `Clé : ${p.api_key_masked}` : "Non configurée";
        info.append(title, sub);

        const pill = document.createElement("span");
        pill.className = `api-pill ${p.actif ? "live" : "sandbox"}`;
        pill.textContent = p.actif ? `${p.mode} • Actif` : p.mode;

        btn.append(info, pill);
        btn.addEventListener("click", () => remplirFormulairePasserelle(p.provider_name));
        apiProvidersStatus.appendChild(btn);
    });
}

function rendreTransactions(transactions) {
    txList.innerHTML = "";
    if (!transactions || transactions.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-card";
        empty.textContent = "Aucune transaction enregistrée.";
        txList.appendChild(empty);
        return;
    }

    transactions.forEach((tx) => {
        const card = document.createElement("div");
        card.className = "admin-row-card";

        const info = document.createElement("div");
        info.className = "admin-row-info";
        const strong = document.createElement("strong");
        strong.textContent = `${tx.reference} • ${tx.titre} (${tx.signe}${formaterF(tx.montant)})`;
        const small = document.createElement("small");
        small.textContent = `Mode : ${tx.mode_paiement} • Frais : ${formaterF(tx.frais)} • Compte : ${tx.wallet_key}`;
        info.append(strong, small);

        const actions = document.createElement("div");
        actions.className = "admin-row-actions";

        const tag = document.createElement("span");
        tag.className = `status-tag ${tx.statut}`;
        tag.textContent = tx.statut;
        actions.appendChild(tag);

        if (tx.statut !== "CONFIRMEE") {
            const btnOk = document.createElement("button");
            btnOk.type = "button";
            btnOk.className = "small-pill-btn primary";
            btnOk.textContent = "Valider";
            btnOk.addEventListener("click", () => majStatutTx(tx.id, "CONFIRMEE"));
            actions.appendChild(btnOk);
        }

        if (tx.statut !== "ANNULEE") {
            const btnCancel = document.createElement("button");
            btnCancel.type = "button";
            btnCancel.className = "small-pill-btn";
            btnCancel.textContent = "Annuler";
            btnCancel.addEventListener("click", () => majStatutTx(tx.id, "ANNULEE"));
            actions.appendChild(btnCancel);
        }

        card.append(info, actions);
        txList.appendChild(card);
    });
}

function rendreUtilisateurs(users) {
    usersList.innerHTML = "";
    if (!users || users.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-card";
        empty.textContent = "Aucun utilisateur inscrit.";
        usersList.appendChild(empty);
        return;
    }

    users.forEach((u) => {
        const card = document.createElement("div");
        card.className = "admin-row-card";

        const info = document.createElement("div");
        info.className = "admin-row-info";
        const strong = document.createElement("strong");
        strong.textContent = `${u.prenom} ${u.nom} (${u.operateur_prefere})`;
        const small = document.createElement("small");
        small.textContent = `Tél : ${u.telephone || "—"} • Email : ${u.email || "—"} • ${u.provider === "google" ? "Google" : "Téléphone"}`;
        info.append(strong, small);

        const tag = document.createElement("span");
        tag.className = "status-tag CONFIRMEE";
        tag.textContent = u.cgu_accepted_at ? "CGU OK" : "Inscrit";

        card.append(info, tag);
        usersList.appendChild(card);
    });
}

function rendreMessages(messages) {
    messagesList.innerHTML = "";
    if (!messages || messages.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-card";
        empty.textContent = "Aucun message support.";
        messagesList.appendChild(empty);
        return;
    }

    messages.forEach((m) => {
        const card = document.createElement("div");
        card.className = "admin-row-card";

        const info = document.createElement("div");
        info.className = "admin-row-info";
        const strong = document.createElement("strong");
        strong.textContent = `${m.ticket} • ${m.nom} (${m.contact})`;
        const small = document.createElement("small");
        small.textContent = `[${m.sujet}] ${m.message}`;
        info.append(strong, small);

        const btnDel = document.createElement("button");
        btnDel.type = "button";
        btnDel.className = "small-pill-btn";
        btnDel.textContent = "Supprimer";
        btnDel.addEventListener("click", () => supprimerMessage(m.id));

        card.append(info, btnDel);
        messagesList.appendChild(card);
    });
}

async function chargerDashboard() {
    try {
        const [resDash, resProv] = await Promise.all([
            fetch("/api/admin/dashboard", { headers: adminHeaders() }),
            fetch("/api/payments/providers", { headers: adminHeaders() })
        ]);

        if (resDash.status === 401 || resProv.status === 401) {
            setToken("");
            loginView.hidden = false;
            dashboardView.hidden = true;
            logoutBtn.hidden = true;
            return;
        }

        const dash = await resDash.json();
        const prov = await resProv.json();

        loginView.hidden = true;
        dashboardView.hidden = false;
        logoutBtn.hidden = false;

        document.getElementById("kpi-users").textContent = dash.stats.users_count;
        document.getElementById("kpi-tx").textContent = dash.stats.total_tx;
        document.getElementById("kpi-volume").textContent = formaterF(dash.stats.volume_transferts);
        document.getElementById("kpi-frais").textContent = formaterF(dash.stats.total_frais);
        document.getElementById("kpi-balance").textContent = formaterF(dash.stats.total_balance);
        document.getElementById("kpi-messages").textContent = dash.stats.messages_count;

        rendreTransactions(dash.transactions);
        rendreUtilisateurs(dash.users);
        rendreMessages(dash.messages);

        if (prov.success) {
            passerellesCache = prov.providers || [];
            if (webhookUrlCode && prov.webhook_endpoint) {
                webhookUrlCode.textContent = `${window.location.origin}${prov.webhook_endpoint}`;
            }
            rendrePasserellesAPI();
            remplirFormulairePasserelle(apiProviderSelect.value);
        }
    } catch {
        afficherToast("Serveur indisponible.");
    }
}

async function majStatutTx(id, statut) {
    const res = await fetch(`/api/admin/transactions/${id}`, {
        method: "PATCH",
        headers: adminHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ statut })
    });
    const data = await res.json();
    afficherToast(data.message || "Mis à jour.");
    await chargerDashboard();
}

async function supprimerMessage(id) {
    const res = await fetch(`/api/admin/messages/${id}`, {
        method: "DELETE",
        headers: adminHeaders()
    });
    const data = await res.json();
    afficherToast(data.message || "Supprimé.");
    await chargerDashboard();
}

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    loginFeedback.textContent = "Connexion...";
    try {
        const res = await fetch("/api/admin/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username: document.getElementById("admin-username").value.trim(),
                password: document.getElementById("admin-password").value
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            loginFeedback.className = "contact-feedback error";
            loginFeedback.textContent = data.message || "Accès refusé.";
            return;
        }
        setToken(data.token);
        loginForm.reset();
        loginFeedback.textContent = "";
        await chargerDashboard();
    } catch {
        loginFeedback.className = "contact-feedback error";
        loginFeedback.textContent = "Serveur indisponible.";
    }
});

logoutBtn.addEventListener("click", async () => {
    await fetch("/api/admin/logout", { method: "POST", headers: adminHeaders() }).catch(() => {});
    setToken("");
    loginView.hidden = false;
    dashboardView.hidden = true;
    logoutBtn.hidden = true;
});

refreshBtn.addEventListener("click", chargerDashboard);

apiProviderSelect.addEventListener("change", () => remplirFormulairePasserelle(apiProviderSelect.value));

copyWebhookBtn.addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText(webhookUrlCode.textContent);
        afficherToast("URL Webhook copiée !");
    } catch {
        afficherToast("Copie impossible.");
    }
});

apiProviderForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    apiProviderFeedback.textContent = "Enregistrement...";
    try {
        const res = await fetch("/api/payments/providers", {
            method: "POST",
            headers: adminHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({
                provider_name: apiProviderSelect.value,
                mode: apiModeSelect.value,
                merchant_id: apiMerchantInput.value.trim(),
                api_key: apiPublicKeyInput.value.trim(),
                api_secret: apiSecretKeyInput.value.trim(),
                callback_url: apiCallbackInput.value.trim(),
                actif: apiProviderActive.checked
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            apiProviderFeedback.className = "contact-feedback error";
            apiProviderFeedback.textContent = data.message || "Erreur.";
            return;
        }
        passerellesCache = data.providers || [];
        rendrePasserellesAPI();
        remplirFormulairePasserelle(apiProviderSelect.value);
        apiProviderFeedback.className = "contact-feedback success";
        apiProviderFeedback.textContent = data.message;
        afficherToast(data.message);
    } catch {
        apiProviderFeedback.className = "contact-feedback error";
        apiProviderFeedback.textContent = "Serveur indisponible.";
    }
});

if (getToken()) {
    chargerDashboard();
}
