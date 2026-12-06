// ============================================================================
// appeal.js – Skrypt strony odwołań od bana (Parafia Kremuwka)
// Współpracuje z Papaj Botem (index.js) oraz plikiem odwolania/statusy.json
// ============================================================================

const APPEAL_CONFIG = {
  // Wklej tutaj pełny URL webhooka z kanału skonfigurowanego w /ustawodwolania:
  webhookUrl: "https://discord.com/api/webhooks/1579103726562582531/uKz7xMk2ZlKr1JyIsofIn9uLOUsKm3VTqle-Pwd24BF2W00y_hqw05yDoXsk9XuUZziM",

  // Nazwa repozytorium GitHub w formacie "LOGIN/REPO", np. "SatsumaPL/kremuwka":
  githubRepo: "zinccarbonbattery/strona-kremuwka",
  githubBranch: "main",
  statusFilePath: "odwolania/statusy.json",

  // Jak długo po wysłaniu formularza skrypt ma czekać na odpowiedź bota (ms):
  pollTimeoutMs: 15000,
  pollIntervalMs: 1800,
};

const BLOCKED_APPEAL_STATUSES = new Set([
  "BLOCKED_ILLEGAL",
  "COOLDOWN_BAN_1M",
  "COOLDOWN_PENANCE_6_5M",
  "COOLDOWN_REJECTED",
  "REJECTED",
]);

let captchaNumA = 0;
let captchaNumB = 0;

function refreshCaptcha() {
  captchaNumA = Math.floor(Math.random() * 9) + 1;
  captchaNumB = Math.floor(Math.random() * 9) + 1;

  const questionEl =
    document.getElementById("captcha-question") ||
    document.getElementById("captchaQuestion") ||
    document.querySelector("[data-captcha-question]");

  if (questionEl) {
    questionEl.textContent = `${captchaNumA} + ${captchaNumB} = ?`;
  }
}

function escapeHtml(unsafe) {
  return String(unsafe || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getStatusContainer() {
  return (
    document.getElementById("status-box") ||
    document.getElementById("result-box") ||
    document.getElementById("appeal-status") ||
    document.querySelector("[data-appeal-status]")
  );
}

function showStatusMessage(variant, title, htmlBody) {
  const container = getStatusContainer();
  if (!container) {
    const plainText = `${title}\n${String(htmlBody || "").replace(/<[^>]+>/g, "")}`;
    alert(plainText);
    return;
  }

  const palette = {
    loading: {
      bg: "rgba(244, 185, 66, 0.12)",
      border: "#f4b942",
      titleColor: "#ffd166",
    },
    success: {
      bg: "rgba(46, 204, 113, 0.14)",
      border: "#2ecc71",
      titleColor: "#58e694",
    },
    error: {
      bg: "rgba(231, 76, 60, 0.16)",
      border: "#e74c3c",
      titleColor: "#ff7b7b",
    },
    info: {
      bg: "rgba(88, 101, 242, 0.15)",
      border: "#5865f2",
      titleColor: "#9aa5ff",
    },
  };

  const style = palette[variant] || palette.info;

  container.style.display = "block";
  container.style.marginTop = "16px";
  container.style.padding = "14px 16px";
  container.style.borderRadius = "10px";
  container.style.backgroundColor = style.bg;
  container.style.border = `1px solid ${style.border}`;
  container.innerHTML =
    `<div style="font-weight:700;color:${style.titleColor};margin-bottom:6px;">${escapeHtml(title)}</div>` +
    `<div style="color:#f2f3f5;line-height:1.5;font-size:0.95rem;">${htmlBody}</div>`;
}

function generateAppealCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "ODW-";
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function isValidDiscordUserId(userId) {
  return /^\d{17,20}$/.test(String(userId || "").trim());
}

async function fetchStatusMapFromGitHub() {
  const repo = String(APPEAL_CONFIG.githubRepo || "").trim();
  if (!repo || repo.includes("TWOJ_LOGIN_GITHUB")) {
    return null;
  }

  const apiUrl =
    `https://api.github.com/repos/${repo}/contents/${APPEAL_CONFIG.statusFilePath}` +
    `?ref=${encodeURIComponent(APPEAL_CONFIG.githubBranch)}&_=${Date.now()}`;

  try {
    const response = await fetch(apiUrl, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github.raw+json",
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return data && typeof data === "object" ? data : null;
  } catch (_) {
    return null;
  }
}

function formatBlockedReasonHtml(entry) {
  const reasonText = escapeHtml(
    entry?.reasonNote || entry?.statusLabel || "Twoje odwołanie zostało zablokowane przez regulamin odwołań."
  );
  const unlockText = entry?.unlockAtText
    ? `<br><strong>Możliwość odwołania od:</strong> ${escapeHtml(entry.unlockAtText)}`
    : "";
  return `${reasonText}${unlockText}`;
}

async function checkEligibilityBeforeSending(userId) {
  const statusData = await fetchStatusMapFromGitHub();
  if (!statusData || !statusData.by_user) {
    return { allowed: true };
  }

  const entry = statusData.by_user[userId];
  if (!entry) {
    return { allowed: true };
  }

  if (BLOCKED_APPEAL_STATUSES.has(entry.status)) {
    return {
      allowed: false,
      title: "❌ Nie możesz teraz złożyć odwołania",
      html: formatBlockedReasonHtml(entry),
    };
  }

  if (entry.status === "UNDER_REVIEW") {
    return {
      allowed: false,
      title: "⏳ Masz już aktywne odwołanie w trakcie sprawdzania",
      html: `Twoje zgłoszenie <strong>${escapeHtml(entry.appealId || "")}</strong> jest już rozpatrywane przez administrację.`,
    };
  }

  return { allowed: true };
}

async function waitForBotDecision(appealCode, userId) {
  const deadline = Date.now() + APPEAL_CONFIG.pollTimeoutMs;

  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, APPEAL_CONFIG.pollIntervalMs));

    const statusData = await fetchStatusMapFromGitHub();
    if (!statusData) continue;

    const byCode = statusData.by_code?.[appealCode];
    const byUser = statusData.by_user?.[userId];

    // Najpierw sprawdzamy konkretny wpis po kodzie zgłoszenia, a w razie czego wpis użytkownika
    const record = byCode || (byUser && byUser.appealId === appealCode ? byUser : null) || byUser;
    if (!record) continue;

    if (BLOCKED_APPEAL_STATUSES.has(record.status)) {
      showStatusMessage(
        "error",
        `❌ Odwołanie zostało odrzucone (${appealCode})`,
        formatBlockedReasonHtml(record)
      );
      return "REJECTED_BY_BOT";
    }

    if (record.status === "UNDER_REVIEW") {
      showStatusMessage(
        "success",
        `✅ Odwołanie przyjęte do rozpatrzenia (${appealCode})`,
        `Twoje odwołanie przeszło wstępną weryfikację i trafiło do administracji.<br><strong>Status:</strong> ${escapeHtml(
          record.statusLabel || "Sprawdzane przez administrację"
        )}`
      );
      return "ACCEPTED_FOR_REVIEW";
    }
  }

  // Jeśli bot nie zdążył zaktualizować statusy.json w czasie oczekiwania,
  // nie ogłaszamy na sztywno "sukcesu", tylko informujemy o statusie oczekiwania na weryfikację bota.
  showStatusMessage(
    "info",
    `⏳ Wysłano do weryfikacji bota (${appealCode})`,
    "Zgłoszenie zostało wysłane na kanał odwołań. Jeśli podlega karencji lub blokadzie (np. <code>nielegal</code>, manualny ban, ban po warnie w pokucie), bot odrzuci je automatycznie. Kliknij „Sprawdź status” za kilka sekund, aby zobaczyć wynik."
  );
  return "PENDING";
}

function getFormFields() {
  const form =
    document.getElementById("appeal-form") ||
    document.getElementById("odwolanie-form") ||
    document.querySelector("form");

  const userIdInput =
    document.getElementById("user-id") ||
    document.getElementById("userId") ||
    document.getElementById("discord-id") ||
    form?.querySelector('[name="userId"], [name="user_id"]');

  const banReasonInput =
    document.getElementById("ban-reason") ||
    document.getElementById("banReason") ||
    document.getElementById("powod-bana") ||
    form?.querySelector('[name="banReason"], [name="ban_reason"]');

  const appealReasonInput =
    document.getElementById("appeal-reason") ||
    document.getElementById("appealReason") ||
    document.getElementById("uzasadnienie") ||
    form?.querySelector('[name="appealReason"], [name="appeal_reason"]');

  const captchaInput =
    document.getElementById("captcha-answer") ||
    document.getElementById("captchaAnswer") ||
    document.getElementById("captcha") ||
    form?.querySelector('[name="captcha"]');

  const checkButton =
    document.getElementById("check-status-btn") ||
    document.getElementById("checkStatusBtn") ||
    document.querySelector("[data-check-status]");

  return {
    form,
    userIdInput,
    banReasonInput,
    appealReasonInput,
    captchaInput,
    checkButton,
  };
}

document.addEventListener("DOMContentLoaded", () => {
  refreshCaptcha();

  const {
    form,
    userIdInput,
    banReasonInput,
    appealReasonInput,
    captchaInput,
    checkButton,
  } = getFormFields();

  if (checkButton && userIdInput) {
    checkButton.addEventListener("click", async () => {
      const uid = String(userIdInput.value || "").trim();
      if (!isValidDiscordUserId(uid)) {
        showStatusMessage(
          "error",
          "⚠️ Niepoprawne User ID",
          "Podaj prawidłowe 17–20 cyfrowe ID użytkownika Discord."
        );
        return;
      }

      showStatusMessage("loading", "🔍 Sprawdzam status...", "Pobieram aktualny status z kartoteki...");
      const statusData = await fetchStatusMapFromGitHub();

      if (!statusData) {
        showStatusMessage(
          "info",
          "ℹ️ Brak dostępu do pliku statusów",
          "Sprawdź konfigurację <code>githubRepo</code> w pliku <code>appeal.js</code>."
        );
        return;
      }

      const entry = statusData.by_user?.[uid];
      if (!entry) {
        showStatusMessage(
          "info",
          "ℹ️ Brak blokad dla tego ID",
          "Dla tego ID nie ma aktywnej blokady w pliku statusów. Możesz wypełnić i wysłać formularz."
        );
        return;
      }

      const isBlocked = BLOCKED_APPEAL_STATUSES.has(entry.status);
      showStatusMessage(
        isBlocked ? "error" : entry.status === "ACCEPTED" ? "success" : "info",
        `${isBlocked ? "❌" : "📋"} Status: ${entry.statusLabel || entry.status}`,
        formatBlockedReasonHtml(entry)
      );
    });
  }

  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    const uid = String(userIdInput?.value || "").trim();
    const banReason = String(banReasonInput?.value || "").trim();
    const appealReason = String(appealReasonInput?.value || "").trim();
    const captchaValue = Number(String(captchaInput?.value || "").trim());

    if (!isValidDiscordUserId(uid)) {
      showStatusMessage(
        "error",
        "⚠️ Niepoprawne User ID",
        "Wpisz poprawne 17–20 cyfrowe ID konta Discord."
      );
      return;
    }

    if (!banReason || !appealReason) {
      showStatusMessage(
        "error",
        "⚠️ Brak wymaganych danych",
        "Uzupełnij zarówno powód bana, jak i uzasadnienie odwołania."
      );
      return;
    }

    if (Number.isNaN(captchaValue) || captchaValue !== captchaNumA + captchaNumB) {
      showStatusMessage(
        "error",
        "❌ Zły wynik CAPTCHA",
        "Policz działanie jeszcze raz i spróbuj ponownie."
      );
      refreshCaptcha();
      return;
    }

    if (!APPEAL_CONFIG.webhookUrl || APPEAL_CONFIG.webhookUrl.includes("WKLEJ_TUTAJ_URL_WEBHOOKA")) {
      showStatusMessage(
        "error",
        "⚠️ Brak skonfigurowanego webhooka",
        "Wklej poprawny adres URL webhooka w zmiennej <code>webhookUrl</code> na górze pliku <code>appeal.js</code>."
      );
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      showStatusMessage(
        "loading",
        "⏳ Sprawdzam uprawnienia do odwołania...",
        "Weryfikuję karencje oraz status w bazie odwołań..."
      );

      const eligibility = await checkEligibilityBeforeSending(uid);
      if (!eligibility.allowed) {
        showStatusMessage("error", eligibility.title, eligibility.html);
        refreshCaptcha();
        return;
      }

      const appealCode = generateAppealCode();
      showStatusMessage(
        "loading",
        "📨 Wysyłam zgłoszenie i czekam na odpowiedź bota...",
        `Kod zgłoszenia: <strong>${escapeHtml(appealCode)}</strong>. Sprawdzam, czy odwołanie nie podlega blokadzie lub karencji...`
      );

      const webhookResponse = await fetch(APPEAL_CONFIG.webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          content: JSON.stringify({
            appealCode,
            userId: uid,
            banReason,
            appealReason,
          }),
        }),
      });

      if (!webhookResponse.ok) {
        showStatusMessage(
          "error",
          "❌ Błąd wysyłania webhooka",
          `Nie udało się wysłać zgłoszenia (kod odpowiedzi HTTP: <strong>${webhookResponse.status}</strong>).`
        );
        return;
      }

      const outcome = await waitForBotDecision(appealCode, uid);
      if (outcome === "ACCEPTED_FOR_REVIEW") {
        form.reset();
      }
      refreshCaptcha();
    } catch (err) {
      showStatusMessage(
        "error",
        "❌ Błąd połączenia",
        `Wystąpił błąd podczas komunikacji: <code>${escapeHtml(err?.message || "nieznany błąd")}</code>`
      );
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
});
