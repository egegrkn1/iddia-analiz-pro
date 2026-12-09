
"use strict";

// IDDIA ANALIZ PRO
// SportScore - Gunluk mac fiksturleri

const API_BASE = "https://sportscore.com/api/v1/fixtures/";

const matchesContainer = document.getElementById("matches");
const analysisContainer = document.getElementById("analysis");
const dateInput = document.getElementById("matchDate");
const leagueSelect = document.getElementById("league");

let allMatches = [];
let loading = false;

function localDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function teamName(match, side) {
  const team = side === "home"
    ? match.home || match.home_team || match.teams?.home
    : match.away || match.away_team || match.teams?.away;

  if (typeof team === "object" && team !== null) {
    return team.name || "Bilinmiyor";
  }

  return team || "Bilinmiyor";
}

function competitionName(match) {
  const competition =
    match.competition || match.league || match.tournament;

  if (typeof competition === "object" && competition !== null) {
    return competition.name || "Futbol";
  }

  return competition || "Futbol";
}

function matchStatus(match) {
  const status = String(
    match.status?.name || match.status || ""
  ).toLowerCase();

  if (
    status.includes("live") ||
    status.includes("progress") ||
    status.includes("in_play") ||
    status.includes("in play") ||
    status.includes("half")
  ) return "CANLI";

  if (
    status.includes("finish") ||
    status.includes("ended") ||
    status.includes("full time")
  ) return "BİTTİ";

  if (
    status.includes("upcoming") ||
    status.includes("scheduled") ||
    status.includes("not_started") ||
    status.includes("not started") ||
    status.includes("timed")
  ) return "BAŞLAMADI";

  return match.status?.name || match.status || "BİLİNMİYOR";
}

function matchTime(match) {
  const value =
    match.time || match.date || match.start_time;

  if (!value) return "Saat bilinmiyor";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Saat bilinmiyor";

  return date.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function matchDate(match) {
  const value = match.time || match.date || match.start_time;

  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return localDate(date);
}

function getScore(match) {
  const home =
    match.home_score ??
    match.score?.home ??
    match.scores?.home_score ??
    "-";

  const away =
    match.away_score ??
    match.score?.away ??
    match.scores?.away_score ??
    "-";

  return `${home} - ${away}`;
}

function getLeagueKey() {
  return leagueSelect?.value || "all";
}

function renderMatches() {
  if (!matchesContainer) return;

  let filtered = [...allMatches];

  const leagueNames = {
    "eng.1": ["premier league"],
    "esp.1": ["la liga"],
    "ger.1": ["bundesliga"],
    "ita.1": ["serie a"],
    "fra.1": ["ligue 1"],
    "tur.1": ["süper lig", "super lig"],
    "uefa.champions": ["champions league"]
  };

  const selectedLeague = getLeagueKey();

  if (selectedLeague !== "all" && leagueNames[selectedLeague]) {
    filtered = filtered.filter(match => {
      const name = competitionName(match).toLowerCase();

      return leagueNames[selectedLeague].some(item =>
        name.includes(item)
      );
    });
  }

  if (filtered.length === 0) {
    matchesContainer.innerHTML =
      '<p class="empty">Bu tarihte veya ligde maç bulunamadı.</p>';
    return;
  }

  // Canli maclar once, sonra baslayacaklar, sonra bitenler
  const order = {
    "CANLI": 0,
    "BAŞLAMADI": 1,
    "BİTTİ": 2
  };

  filtered.sort((a, b) =>
    (order[matchStatus(a)] ?? 3) -
    (order[matchStatus(b)] ?? 3)
  );

  matchesContainer.innerHTML = filtered.map((match, index) => {
    const status = matchStatus(match);

    return `
      <div class="match">
        <div class="competition">
          ${safe(competitionName(match))}
        </div>

        <div class="teams">
          <span>${safe(teamName(match, "home"))}</span>
          <strong class="score">${safe(getScore(match))}</strong>
          <span>${safe(teamName(match, "away"))}</span>
        </div>

        <div class="match-info">
          <span>${status === "CANLI" ? "🔴 " : ""}
            ${safe(status)}
          </span>
          <span>${safe(matchTime(match))}</span>
        </div>

        <button
          class="analysis-button"
          type="button"
          data-index="${index}">
          Maç detayını göster
        </button>
      </div>
    `;
  }).join("");

  matchesContainer
    .querySelectorAll(".analysis-button")
    .forEach(button => {
      button.addEventListener("click", () => {
        showAnalysis(filtered[Number(button.dataset.index)]);
      });
    });
}

function showAnalysis(match) {
  if (!analysisContainer || !match) return;

  analysisContainer.innerHTML = `
    <h3>
      ${safe(teamName(match, "home"))}
      -
      ${safe(teamName(match, "away"))}
    </h3>

    <p>Lig: ${safe(competitionName(match))}</p>
    <p>Skor: ${safe(getScore(match))}</p>
    <p>Durum: ${safe(matchStatus(match))}</p>
    <p>Saat: ${safe(matchTime(match))}</p>

    <p>Bu maç için henüz son 20 maç,
    sakatlıklar ve kadro verileri doğrulanmadı.
    Bu nedenle otomatik bahis tahmini üretilmemiştir.</p>
  `;

  analysisContainer.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
}

async function loadMatches() {
  if (loading || !matchesContainer) return;

  loading = true;

  const selectedDate =
    dateInput?.value || localDate();

  matchesContainer.innerHTML =
    "<p>Maçlar yükleniyor...</p>";

  try {
    const url =
      `${API_BASE}?sport=football&date=${encodeURIComponent(selectedDate)}&limit=100`;

    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: {
        "Accept": "application/json"
      }
    });

    if (!response.ok) {
      throw new Error(`API hatası: ${response.status}`);
    }

    const data = await response.json();

    const matches =
      data.matches ||
      data.fixtures ||
      data.data?.matches ||
      data.data?.fixtures;

    if (!Array.isArray(matches)) {
      throw new Error("Maç listesi bulunamadı.");
    }

    allMatches = matches;

    renderMatches();

    console.log("SportScore maç verileri:", allMatches);

  } catch (error) {
    console.error("Maç yükleme hatası:", error);

    matchesContainer.innerHTML = `
      <p class="empty">
        Maçlar yüklenemedi. Tekrar deneyebilirsin.
      </p>
      <button id="retryButton" type="button">
        Tekrar dene
      </button>
    `;

    document.getElementById("retryButton")
      ?.addEventListener("click", loadMatches);

  } finally {
    loading = false;
  }
}

// Tarih ve lig filtreleri
if (dateInput) {
  if (!dateInput.value) {
    dateInput.value = localDate();
  }

  dateInput.addEventListener("change", loadMatches);
}

leagueSelect?.addEventListener("change", renderMatches);

// SportScore kaynak gösterimi
if (!document.getElementById("sportscore-credit")) {
  const credit = document.createElement("p");

  credit.id = "sportscore-credit";
  credit.style.cssText =
    "text-align:center;padding:15px;font-size:13px;";

  credit.innerHTML =
    'Powered by <a href="https://sportscore.com/" target="_blank" rel="noopener">SportScore</a>';

  document.body.appendChild(credit);
}

// İlk yükleme
loadMatches();

// Canlı güncellemeler
setInterval(loadMatches, 60000);
