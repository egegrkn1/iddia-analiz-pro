
"use strict";

// IDDIA ANALIZ PRO
// SportScore - Mac Fikstur Sistemi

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

function getStartDate(match) {
  const value =
    match.start_time ||
    match.starting_at ||
    match.datetime ||
    match.time ||
    match.date ||
    match.fixture?.date;

  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function matchStatus(match) {
  const raw = match.status?.name ||
    match.status?.short ||
    match.status ||
    match.state ||
    "";

  const status = String(raw).toLowerCase().replace(/[\s-]+/g, "_");

  if (
    ["live", "in_play", "playing", "1h", "2h", "ht",
     "extra_time", "penalties"].includes(status) ||
    status.includes("progress") ||
    status.includes("half")
  ) return "CANLI";

  if (
    ["finished", "ft", "aet", "pen", "ended", "complete"].includes(status) ||
    status.includes("finish") ||
    status.includes("ended")
  ) return "BİTTİ";

  if (
    ["upcoming", "scheduled", "not_started", "timed",
     "ns", "fixture", "pending", "notstarted"].includes(status) ||
    status.includes("upcoming") ||
    status.includes("scheduled") ||
    status.includes("not_started")
  ) return "BAŞLAMADI";

  // Durum bilgisi yoksa başlangıç saatine göre kontrol et
  const start = getStartDate(match);

  if (start && start.getTime() > Date.now()) {
    return "BAŞLAMADI";
  }

  return "BİLİNMİYOR";
}

function matchTime(match) {
  const date = getStartDate(match);

  if (!date) return "Saat bilinmiyor";

  return date.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul"
  });
}

function matchDate(match) {
  const date = getStartDate(match);

  if (!date) return "";

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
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

  // Once baslamamis, sonra canli, sonra bitmis
  const order = {
    "BAŞLAMADI": 0,
    "CANLI": 1,
    "BİTTİ": 2,
    "BİLİNMİYOR": 3
  };

  filtered.sort((a, b) => {
    const statusDifference =
      order[matchStatus(a)] - order[matchStatus(b)];

    if (statusDifference !== 0) return statusDifference;

    const dateA = getStartDate(a)?.getTime() || 0;
    const dateB = getStartDate(b)?.getTime() || 0;

    return dateA - dateB;
  });

  if (filtered.length === 0) {
    matchesContainer.innerHTML =
      '<p class="empty">Bu tarihte maç bulunamadı.</p>';
    return;
  }

  matchesContainer.innerHTML = filtered.map((match, index) => {
    const status = matchStatus(match);

    return `
      <div class="match">
        <div class="competition">
          ${safe(competitionName(match))}
        </div>

        <div class="teams">
          <span>${safe(teamName(match, "home"))}</span>
          <strong class="score">
            ${status === "BAŞLAMADI" ? "VS" : safe(getScore(match))}
          </strong>
          <span>${safe(teamName(match, "away"))}</span>
        </div>

        <div class="match-info">
          <span>
            ${status === "CANLI" ? "🔴" : ""}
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
    <p>Durum: ${safe(matchStatus(match))}</p>
    <p>Saat: ${safe(matchTime(match))}</p>
    <p>Tarih: ${safe(matchDate(match))}</p>
    <p>Skor: ${safe(getScore(match))}</p>

    <hr>

    <h4>Bahis Analizi</h4>

    <p>
      Bu maç için son 20 maç performansı,
      oyuncu kadroları, sakatlıklar ve bahis
      oranları henüz doğrulanmadı.
    </p>

    <p>
      Gerçek veriler elde edilmeden tahmin
      veya bahis oranı üretilmeyecektir.
    </p>
  `;

  analysisContainer.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
}

function extractMatches(data) {
  const possibleLists = [
    data.matches,
    data.fixtures,
    data.events,
    data.data?.matches,
    data.data?.fixtures,
    data.data?.events,
    data.result?.matches,
    data.result?.fixtures
  ];

  return possibleLists.find(Array.isArray) || null;
}

async function loadMatches() {
  if (loading || !matchesContainer) return;

  loading = true;

  const selectedDate =
    dateInput?.value || localDate();

  matchesContainer.innerHTML =
    "<p>Maçlar yükleniyor...</p>";

  try {
    const params = new URLSearchParams({
      sport: "football",
      date: selectedDate,
      status: "upcoming",
      limit: "100"
    });

    const url = `${API_BASE}?${params.toString()}`;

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

    console.log("SportScore API cevabı:", data);

    const matches = extractMatches(data);

    if (!matches) {
      throw new Error("API maç listesi döndürmedi.");
    }

    allMatches = matches;

    renderMatches();

    console.log("Toplam maç:", allMatches.length);

    console.log(
      "Başlamamış maç:",
      allMatches.filter(m => matchStatus(m) === "BAŞLAMADI").length
    );

  } catch (error) {
    console.error("Maç yükleme hatası:", error);

    matchesContainer.innerHTML = `
      <p class="empty">
        Maçlar yüklenemedi.
        API bağlantısını veya veri formatını kontrol et.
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

// Tarih filtresi
if (dateInput) {
  if (!dateInput.value) {
    dateInput.value = localDate();
  }

  dateInput.addEventListener("change", loadMatches);
}

// Lig filtresi
leagueSelect?.addEventListener("change", renderMatches);

// SportScore kaynak bilgisi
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

// Her 60 saniyede yenile
setInterval(loadMatches, 60000);
