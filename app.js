
const API_URL =
  "https://sportscore.com/api/widget/matches/?sport=football&limit=50";

const matchesContainer = document.getElementById("matches");
const analysisContainer = document.getElementById("analysis");
const dateInput = document.getElementById("matchDate");
const leagueSelect = document.getElementById("league");

let allMatches = [];

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function getMatchDate(match) {
  const value = match.time || match.date || match.start_time;
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-CA");
}

function getStatus(status) {
  const s = String(status || "").toLowerCase();

  if (s.includes("live") || s.includes("progress")) return "CANLI";
  if (s.includes("finish") || s.includes("ended")) return "BİTTİ";
  if (s.includes("scheduled") || s.includes("upcoming")) return "BAŞLAMADI";

  return status || "DURUM BİLGİSİ YOK";
}

function renderMatches() {
  if (!matchesContainer) return;

  let filtered = [...allMatches];

  const selectedDate = dateInput?.value;
  const selectedLeague = leagueSelect?.value;

  if (selectedDate) {
    filtered = filtered.filter(match =>
      getMatchDate(match) === selectedDate
    );
  }

  const leagueNames = {
    "eng.1": "premier league",
    "esp.1": "la liga",
    "ger.1": "bundesliga",
    "ita.1": "serie a",
    "fra.1": "ligue 1",
    "tur.1": "süper lig",
    "uefa.champions": "champions league"
  };

  if (selectedLeague && selectedLeague !== "all") {
    const target = leagueNames[selectedLeague];

    if (target) {
      filtered = filtered.filter(match =>
        String(match.competition || "")
          .toLowerCase()
          .includes(target)
      );
    }
  }

  if (filtered.length === 0) {
    matchesContainer.innerHTML =
      '<p class="empty">Bu filtrelerde maç bulunamadı.</p>';
    return;
  }

  matchesContainer.innerHTML = filtered.map((match, index) => {
    const home = match.home || match.home_team || "Ev sahibi";
    const away = match.away || match.away_team || "Deplasman";
    const homeScore = match.home_score ?? "-";
    const awayScore = match.away_score ?? "-";
    const competition = match.competition || "Futbol";
    const status = getStatus(match.status);
    const time = match.time
      ? new Date(match.time).toLocaleString("tr-TR", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        })
      : "";

    return `
      <div class="match" data-index="${index}">
        <div class="competition">${safe(competition)}</div>
        <div class="teams">
          <span>${safe(home)}</span>
          <strong class="score">${safe(homeScore)} - ${safe(awayScore)}</strong>
          <span>${safe(away)}</span>
        </div>
        <div class="match-info">
          <span>${safe(status)}</span>
          <span>${safe(time)}</span>
        </div>
        <button class="analysis-button" data-index="${index}">
          Maç detayını göster
        </button>
      </div>
    `;
  }).join("");

  matchesContainer.querySelectorAll(".analysis-button")
    .forEach(button => {
      button.addEventListener("click", () => {
        showAnalysis(filtered[Number(button.dataset.index)]);
      });
    });
}

function showAnalysis(match) {
  if (!analysisContainer) return;

  const home = match.home || match.home_team || "Ev sahibi";
  const away = match.away || match.away_team || "Deplasman";
  const status = getStatus(match.status);

  analysisContainer.innerHTML = `
    <h3>${safe(home)} - ${safe(away)}</h3>
    <p>Lig: ${safe(match.competition || "Bilinmiyor")}</p>
    <p>Durum: ${safe(status)}</p>
    <p>Skor: ${safe(match.home_score ?? "-")} - ${safe(match.away_score ?? "-")}</p>
    <p>Bu ekranda yalnızca veri kaynağından gelen maç bilgileri gösterilir.
    Son 20 maç, sakatlık ve kadro bilgileri doğrulanmadan tahmin üretilmez.</p>
  `;
}

async function loadMatches() {
  matchesContainer.innerHTML = "<p>Maç verileri yükleniyor...</p>";

  try {
    const response = await fetch(API_URL, {
      method: "GET",
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Sunucu hatası: " + response.status);
    }

    const data = await response.json();

    if (!Array.isArray(data.matches)) {
      throw new Error("Beklenmeyen veri formatı");
    }

    allMatches = data.matches;
    renderMatches();

  } catch (error) {
    console.error("Maç verisi hatası:", error);

    matchesContainer.innerHTML =
      '<p class="empty">Maç verileri alınamadı. Biraz sonra tekrar dene.</p>';
  }
}

dateInput?.addEventListener("change", renderMatches);
leagueSelect?.addEventListener("change", renderMatches);

loadMatches();
setInterval(loadMatches, 60000);
