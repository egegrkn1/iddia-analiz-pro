
"use strict";

/* IDDIA ANALIZ PRO
   Football data: SportScore
*/

const API_URL =
  "https://sportscore.com/api/widget/matches/?sport=football&limit=50";

const matchesContainer = document.getElementById("matches");
const analysisContainer = document.getElementById("analysis");
const dateInput = document.getElementById("matchDate");
const leagueSelect = document.getElementById("league");

let allMatches = [];
let lastUpdate = null;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function getDate(match) {
  const value = match.time || match.date || match.start_time;
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTime(match) {
  const date = getDate(match);
  if (!date) return "Saat bilinmiyor";

  return date.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getStatus(status) {
  const value = String(status || "").toLowerCase();

  if (
    value.includes("live") ||
    value.includes("progress") ||
    value.includes("half")
  ) return "🔴 CANLI";

  if (
    value.includes("finish") ||
    value.includes("ended")
  ) return "BİTTİ";

  if (
    value.includes("upcoming") ||
    value.includes("scheduled") ||
    value.includes("not started")
  ) return "BAŞLAMADI";

  return status || "DURUM BİLİNMİYOR";
}

function getTeamName(match, side) {
  if (side === "home") {
    return match.home || match.home_team || "Ev sahibi";
  }

  return match.away || match.away_team || "Deplasman";
}

function getCompetition(match) {
  return match.competition || match.league || "Futbol";
}

function renderMatches() {
  if (!matchesContainer) return;

  let filtered = [...allMatches];

  if (dateInput && dateInput.value) {
    filtered = filtered.filter(match => {
      const date = getDate(match);
      if (!date) return false;

      return date.toLocaleDateString("en-CA") === dateInput.value;
    });
  }

  if (leagueSelect && leagueSelect.value !== "all") {
    const leagueMap = {
      "eng.1": "premier league",
      "esp.1": "la liga",
      "ger.1": "bundesliga",
      "ita.1": "serie a",
      "fra.1": "ligue 1",
      "tur.1": "süper lig",
      "uefa.champions": "champions league"
    };

    const target = leagueMap[leagueSelect.value];

    if (target) {
      filtered = filtered.filter(match =>
        getCompetition(match).toLowerCase().includes(target)
      );
    }
  }

  if (!filtered.length) {
    matchesContainer.innerHTML =
      '<p class="empty">Seçilen filtrelerde maç bulunamadı.</p>';
    return;
  }

  matchesContainer.innerHTML = filtered.map((match, index) => {
    const home = getTeamName(match, "home");
    const away = getTeamName(match, "away");

    const homeScore = match.home_score ?? "-";
    const awayScore = match.away_score ?? "-";

    return `
      <div class="match">
        <div class="competition">
          ${escapeHTML(getCompetition(match))}
        </div>

        <div class="teams">
          <span>${escapeHTML(home)}</span>

          <strong class="score">
            ${escapeHTML(homeScore)} - ${escapeHTML(awayScore)}
          </strong>

          <span>${escapeHTML(away)}</span>
        </div>

        <div class="match-info">
          <span>${escapeHTML(getStatus(match.status))}</span>
          <span>${escapeHTML(formatTime(match))}</span>
        </div>

        <button
          class="analysis-button"
          data-match-index="${index}"
          type="button">
          Maç analizini göster
        </button>
      </div>
    `;
  }).join("");

  matchesContainer
    .querySelectorAll(".analysis-button")
    .forEach(button => {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.matchIndex);
        showAnalysis(filtered[index]);
      });
    });
}

function showAnalysis(match) {
  if (!analysisContainer || !match) return;

  const home = getTeamName(match, "home");
  const away = getTeamName(match, "away");

  analysisContainer.innerHTML = `
    <h3>${escapeHTML(home)} - ${escapeHTML(away)}</h3>

    <p><strong>Lig:</strong>
    ${escapeHTML(getCompetition(match))}</p>

    <p><strong>Skor:</strong>
    ${escapeHTML(match.home_score ?? "-")} -
    ${escapeHTML(match.away_score ?? "-")}</p>

    <p><strong>Durum:</strong>
    ${escapeHTML(getStatus(match.status))}</p>

    <p><strong>Maç tarihi:</strong>
    ${escapeHTML(formatTime(match))}</p>

    <p>Bu analiz ekranında yalnızca doğrulanmış
    maç verileri gösterilmektedir.</p>

    <p>Henüz son 20 maç performansı, sakatlık,
    ilk 11 ve bahis oranları doğrulanmadığı için
    tahmin oluşturulmamıştır.</p>
  `;
}

function showError(message) {
  if (!matchesContainer) return;

  matchesContainer.innerHTML = `
    <div class="empty">
      <p>${escapeHTML(message)}</p>
      <button id="retryButton" type="button">
        Tekrar dene
      </button>
    </div>
  `;

  document.getElementById("retryButton")
    ?.addEventListener("click", loadMatches);
}

async function loadMatches() {
  if (!matchesContainer) {
    console.error("matches elementi bulunamadı.");
    return;
  }

  matchesContainer.innerHTML =
    "<p>Maç verileri yükleniyor...</p>";

  try {
    const response = await fetch(API_URL, {
      method: "GET",
      cache: "no-store",
      headers: {
        "Accept": "application/json"
      }
    });

    if (!response.ok) {
      throw new Error("Sunucu yanıtı: " + response.status);
    }

    const data = await response.json();

    if (!data || !Array.isArray(data.matches)) {
      throw new Error("API veri formatı beklenenden farklı.");
    }

    allMatches = data.matches;
    lastUpdate = new Date();

    renderMatches();

    console.log("SportScore verileri yüklendi:", allMatches);

  } catch (error) {
    console.error("Veri yükleme hatası:", error);

    showError(
      "Maç verileri alınamadı. İnternet bağlantısını kontrol et ve tekrar dene."
    );
  }
}

/* Filtreler */

dateInput?.addEventListener("change", renderMatches);
leagueSelect?.addEventListener("change", renderMatches);

/* Veri kaynağı bilgilendirmesi */

if (!document.getElementById("sportscore-credit")) {
  const credit = document.createElement("p");

  credit.id = "sportscore-credit";
  credit.style.cssText =
    "text-align:center;padding:15px;font-size:13px;";

  credit.innerHTML =
    'Powered by <a href="https://sportscore.com/" target="_blank" rel="noopener">SportScore</a>';

  document.body.appendChild(credit);
}

/* İlk yükleme ve otomatik yenileme */

loadMatches();

setInterval(loadMatches, 60000);
