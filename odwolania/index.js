    // =========================================================================
    // WKLEJ TUTAJ URL DISCORD WEBHOOKA Z KANAŁU USTAWIONEGO PRZEZ /ustawodwolania
    // =========================================================================
    const APPEALS_INBOX_WEBHOOK_URL = "https://discord.com/api/webhooks/1579103726562582531/uKz7xMk2ZlKr1JyIsofIn9uLOUsKm3VTqle-Pwd24BF2W00y_hqw05yDoXsk9XuUZziM";

    // Plik ze statusami aktualizowany automatycznie przez Papaj Bota w repozytorium GitHub Pages
    const PUBLIC_STATUSES_JSON_URL = "./statusy.json";

    const tabSubmitBtn = document.getElementById("tabSubmitBtn");
    const tabStatusBtn = document.getElementById("tabStatusBtn");
    const submitCard = document.getElementById("submitCard");
    const statusCard = document.getElementById("statusCard");

    const form = document.getElementById("appealForm");
    const userIdInput = document.getElementById("userId");
    const banReasonInput = document.getElementById("banReason");
    const appealReasonInput = document.getElementById("appealReason");
    const captchaQuestionEl = document.getElementById("captchaQuestion");
    const captchaAnswerInput = document.getElementById("captchaAnswer");
    const refreshCaptchaBtn = document.getElementById("refreshCaptchaBtn");
    const submitBtn = document.getElementById("submitBtn");
    const submitStatusBox = document.getElementById("submitStatusBox");

    const statusCheckForm = document.getElementById("statusCheckForm");
    const lookupQueryInput = document.getElementById("lookupQuery");
    const checkStatusBtn = document.getElementById("checkStatusBtn");
    const lookupStatusBox = document.getElementById("lookupStatusBox");

    let expectedCaptchaAnswer = "";

    function switchTab(mode) {
      if (mode === "submit") {
        tabSubmitBtn.classList.add("active");
        tabStatusBtn.classList.remove("active");
        submitCard.classList.remove("hidden");
        statusCard.classList.add("hidden");
      } else {
        tabStatusBtn.classList.add("active");
        tabSubmitBtn.classList.remove("active");
        statusCard.classList.remove("hidden");
        submitCard.classList.add("hidden");
      }
    }

    tabSubmitBtn.addEventListener("click", () => switchTab("submit"));
    tabStatusBtn.addEventListener("click", () => switchTab("status"));

    function showBox(el, type, html) {
      el.className = `status-box ${type}`;
      el.innerHTML = html;
    }

    function generateCaptcha() {
      const a = Math.floor(Math.random() * 14) + 4;
      const b = Math.floor(Math.random() * 11) + 2;
      expectedCaptchaAnswer = String(a + b);
      captchaQuestionEl.textContent = `${a} + ${b} = ?`;
      captchaAnswerInput.value = "";
    }

    function generateAppealCode() {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let code = "ODW-";
      for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
      return code;
    }

    async function fetchPublicStatuses() {
      try {
        const res = await fetch(`${PUBLIC_STATUSES_JSON_URL}?t=${Date.now()}`, {
          cache: "no-store",
        });
        if (!res.ok) return null;
        return await res.json();
      } catch (_) {
        return null;
      }
    }

    refreshCaptchaBtn.addEventListener("click", generateCaptcha);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const userId = userIdInput.value.trim();
      const banReason = banReasonInput.value.trim();
      const appealReason = appealReasonInput.value.trim();
      const captchaAnswer = captchaAnswerInput.value.trim();

      if (!/^\d{17,20}$/.test(userId)) {
        showBox(submitStatusBox, "error", "❌ Podaj poprawne numeryczne <strong>Discord User ID</strong> (17–20 cyfr).");
        userIdInput.focus();
        return;
      }

      if (banReason.length < 3) {
        showBox(submitStatusBox, "error", "❌ Wpisz powód bana (minimum 3 znaki).");
        banReasonInput.focus();
        return;
      }

      if (banReason.toLowerCase().includes("nielegal")) {
        showBox(
          submitStatusBox,
          "error",
          "⛔ <strong>Brak możliwości odwołania:</strong> Bany związane z treściami nielegalnymi są permanentne bez możliwości odwołania."
        );
        return;
      }

      if (appealReason.length < 15) {
        showBox(submitStatusBox, "error", "❌ Uzasadnienie musi mieć minimum 15 znaków.");
        appealReasonInput.focus();
        return;
      }

      if (captchaAnswer !== expectedCaptchaAnswer) {
        showBox(submitStatusBox, "error", "❌ Niepoprawny wynik CAPTCHA. Spróbuj ponownie.");
        generateCaptcha();
        return;
      }

      if (!APPEALS_INBOX_WEBHOOK_URL) {
        showBox(
          submitStatusBox,
          "error",
          "⚠️ Administrator nie wkleił jeszcze URL webhooka w pliku <code>odwolania/index.html</code>."
        );
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = "Sprawdzanie kartoteki i wysyłanie...";

      try {
        // Wstępne sprawdzenie opublikowanej karencji (jeśli plik statusy.json istnieje)
        const statusData = await fetchPublicStatuses();
        const existingUserRecord = statusData?.by_user?.[userId];
        if (existingUserRecord) {
          if (existingUserRecord.status === "BLOCKED_ILLEGAL") {
            showBox(
              submitStatusBox,
              "error",
              `⛔ <strong>Brak możliwości odwołania:</strong> ${existingUserRecord.reasonNote || "Ban za treści nielegalne."}`
            );
            generateCaptcha();
            return;
          }
          if (existingUserRecord.status === "UNDER_REVIEW") {
            showBox(
              submitStatusBox,
              "pending",
              `⏳ Twoje poprzednie zgłoszenie (<code>${existingUserRecord.appealId}</code>) jest już w trakcie sprawdzania przez administrację.`
            );
            generateCaptcha();
            return;
          }
          if (
            existingUserRecord.unlockAtText &&
            ["COOLDOWN_BAN_1M", "COOLDOWN_PENANCE_6_5M", "COOLDOWN_REJECTED", "REJECTED"].includes(
              existingUserRecord.status
            )
          ) {
            showBox(
              submitStatusBox,
              "error",
              `⏳ <strong>Nie możesz się jeszcze odwołać!</strong><br>` +
                `Kolejne odwołanie będziesz mógł złożyć dopiero od: <strong>${existingUserRecord.unlockAtText}</strong>.<br>` +
                `<small>${existingUserRecord.reasonNote || ""}</small>`
            );
            generateCaptcha();
            return;
          }
        }

        const appealCode = generateAppealCode();
        const payloadJson = JSON.stringify({
          appealCode,
          userId,
          banReason,
          appealReason,
        });

        const webhookRes = await fetch(APPEALS_INBOX_WEBHOOK_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: "Kancelaria Odwołań WWW",
            content: `Odebrano odwołanie!\n\`\`\`json\n${payloadJson}\n\`\`\``,
          }),
        });

        if (!webhookRes.ok) {
          throw new Error(`HTTP ${webhookRes.status}`);
        }

        localStorage.setItem("kremuwka_last_appeal_code", appealCode);
        localStorage.setItem("kremuwka_last_user_id", userId);
        lookupQueryInput.value = appealCode;

        form.reset();
        generateCaptcha();
        showBox(
          submitStatusBox,
          "success",
          `✅ <strong>Odebrano odwołanie!</strong> Twój kod śledzenia to: <code>${appealCode}</code>.<br>` +
            "Papaj Bot odebrał zgłoszenie i przekazał je do administracji (chyba że obowiązuje Cię jeszcze okres karencji – wtedy otrzymasz dokładną datę w DM oraz w zakładce <em>Sprawdź status odwołania</em>)."
        );
      } catch (err) {
        showBox(
          submitStatusBox,
          "error",
          "❌ Nie udało się wysłać zgłoszenia do Discord Webhooka. Spróbuj ponownie za chwilę."
        );
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Wyślij odwołanie do Papaj Bota";
      }
    });

    statusCheckForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const rawQuery = lookupQueryInput.value.trim();
      if (!rawQuery) {
        showBox(lookupStatusBox, "error", "❌ Wpisz swoje Discord User ID lub kod zgłoszenia (np. ODW-A1B2C3).");
        return;
      }

      checkStatusBtn.disabled = true;
      checkStatusBtn.textContent = "Sprawdzanie...";

      try {
        const statusData = await fetchPublicStatuses();
        if (!statusData) {
          showBox(
            lookupStatusBox,
            "pending",
            "ℹ️ Baza statusów na stronie nie została jeszcze zsynchronizowana lub zgłoszenie dopiero jest przetwarzane przez bota. Sprawdź też wiadomości prywatne (DM) od Papaj Bota."
          );
          return;
        }

        const upperCode = rawQuery.toUpperCase();
        const record = statusData.by_code?.[upperCode] || statusData.by_user?.[rawQuery];

        if (!record) {
          showBox(
            lookupStatusBox,
            "pending",
            "🔍 Nie znaleziono wpisu dla podanego ID / kodu. Jeśli dopiero wysłałeś odwołanie, odczekaj kilkanaście sekund i kliknij ponownie."
          );
          return;
        }

        if (record.status === "ACCEPTED") {
          showBox(
            lookupStatusBox,
            "success",
            `🕊️ <strong>Status: ZAAKCEPTOWANO (UNBAN)</strong> (${record.appealId || ""})<br>` +
              `${record.reasonNote || "Otrzymałeś unbana i rozpoczął się 3-miesięczny okres pokuty."}<br>` +
              `<small>Zaktualizowano: ${record.updatedAt || statusData.updated_at}</small>`
          );
          return;
        }

        if (record.status === "UNDER_REVIEW") {
          showBox(
            lookupStatusBox,
            "pending",
            `⏳ <strong>Status: SPRAWDZANE PRZEZ ADMINISTRACJĘ</strong> (${record.appealId || ""})<br>` +
              "Twoje odwołanie trafiło do kanału administracji i czeka na decyzję.<br>" +
              `<small>Ostatnia aktualizacja: ${record.updatedAt || statusData.updated_at}</small>`
          );
          return;
        }

        if (record.status === "BLOCKED_ILLEGAL") {
          showBox(
            lookupStatusBox,
            "error",
            `⛔ <strong>Status: BRAK MOŻLIWOŚCI ODWOŁANIA</strong><br>` +
              `${record.reasonNote || "Ban za treści nielegalne nie podlega odwołaniu."}`
          );
          return;
        }

        showBox(
          lookupStatusBox,
          "error",
          `❌ <strong>Status: ${record.statusLabel || "ODRZUCONO / KARENCJA"}</strong><br>` +
            `${record.reasonNote || ""}<br>` +
            (record.unlockAtText
              ? `📅 <strong>Kolejne odwołanie możliwe od:</strong> ${record.unlockAtText}<br>`
              : "") +
            `<small>Zaktualizowano: ${record.updatedAt || statusData.updated_at}</small>`
        );
      } finally {
        checkStatusBtn.disabled = false;
        checkStatusBtn.textContent = "Sprawdź aktualny status";
      }
    });

    const savedCode = localStorage.getItem("kremuwka_last_appeal_code");
    const savedUid = localStorage.getItem("kremuwka_last_user_id");
    if (savedCode) lookupQueryInput.value = savedCode;
    else if (savedUid) lookupQueryInput.value = savedUid;

    generateCaptcha();
