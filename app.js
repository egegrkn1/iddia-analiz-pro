
"use strict";

/* =========================================
   IDDIA ANALIZ PRO
   Football Prediction Engine v2
   Data: SportScore Public API
========================================= */

const API = "https://sportscore.com";

const matchesContainer = document.getElementById("matches");
const analysisContainer = document.getElementById("analysis");
const dateInput = document.getElementById("matchDate");
const leagueSelect = document.getElementById("league");

let allMatches = [];
let teamCache = new Map();
let detailCache = new Map();
let loading = false;

const TEAM_LIMIT = 20;
const REFRESH_TIME = 60000;

/* ---------- GENERAL HELPERS ---------- */

function localDate() {
  const now = new Date();

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("-");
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

function getObject(value) {
  return value && typeof value === "object" ? value : {};
}

function getTeam(match, side) {
  return side === "home"
    ? match.home || match.home_team || match.teams?.home
    : match.away || match.away_team || match.teams?.away;
}

function teamName(match, side) {
  const team = getTeam(match, side);

  if (typeof team === "object" && team !== null) {
    return team.name || team.display_name || "Bilinmiyor";
  }

  return team || "Bilinmiyor";
}

function teamSlug(match, side) {
  const team = getTeam(match, side);

  if (typeof team === "object" && team !== null) {
    if (team.slug) return team.slug;
    if (team.url_slug) return team.url_slug;
  }

  const name = teamName(match, side);

  if (!name || name === "Bilinmiyor") return null;

  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function competitionName(match) {
  const c = match.competition || match.league || match.tournament;

  if (typeof c === "object" && c !== null) {
    return c.name || "Futbol";
  }

  return c || "Futbol";
}

function getMatchId(match) {
  return match.id ||
    match.match_id ||
    match.fixture?.id ||
    match.event_id ||
    null;
}

function getDate(match) {
  const value =
    match.start_time ||
    match.starting_at ||
    match.datetime ||
    match.time ||
    match.date ||
    match.fixture?.date;

  if (!value) return null;

  let date;

  if (typeof value === "number") {
    date = new Date(value < 1000000000000 ? value * 1000 : value);
  } else {
    date = new Date(value);
  }

  return Number.isNaN(date.getTime()) ? null : date;
}

function matchTime(match) {
  const date = getDate(match);

  if (!date) return "Saat bilinmiyor";

  return date.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul"
  });
}

function getStatus(match) {
  const raw = match.status?.name ||
    match.status?.short ||
    match.status ||
    match.state ||
    "";

  const s = String(raw).toLowerCase();

  if (
    s.includes("live") ||
    s.includes("progress") ||
    s.includes("half") ||
    s === "1h" ||
    s === "2h" ||
    s === "ht"
  ) return "CANLI";

  if (
    s.includes("finish") ||
    s.includes("ended") ||
    s === "ft" ||
    s === "aet"
  ) return "BİTTİ";

  if (
    s.includes("upcoming") ||
    s.includes("scheduled") ||
    s.includes("not_started") ||
    s === "ns" ||
    s === "timed"
  ) return "BAŞLAMADI";

  const date = getDate(match);

  if (date && date.getTime() > Date.now()) {
    return "BAŞLAMADI";
  }

  return "BİLİNMİYOR";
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

  return [home, away];
}

function getArray(data) {
  if (Array.isArray(data)) return data;

  const possible = [
    data?.matches,
    data?.fixtures,
    data?.events,
    data?.data?.matches,
    data?.data?.fixtures,
    data?.data?.events,
    data?.result?.matches,
    data?.result?.fixtures
  ];

  return possible.find(Array.isArray) || [];
}

/* ---------- API CONNECTION ---------- */

async function apiRequest(path, params = {}) {
  const query = new URLSearchParams(params);

  const url = `${API}${path}?${query.toString()}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      headers: {
        Accept: "application/json"
      },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`API error ${response.status}`);
    }

    return await response.json();

  } finally {
    clearTimeout(timeout);
  }
}

/* ---------- TEAM RECENT FORM ---------- */

async function getTeamMatches(slug) {
  if (!slug) return [];

  if (teamCache.has(slug)) {
    return teamCache.get(slug);
  }

  const promise = apiRequest("/api/widget/team/", {
    sport: "football",
    slug,
    limit: String(TEAM_LIMIT)
  })
    .then(getArray)
    .catch(error => {
      console.warn("Team data error:", slug, error);
      return [];
    });

  teamCache.set(slug, promise);

  return promise;
}

function getFinishedMatches(matches) {
  return matches
    .filter(match => {
      const status = getStatus(match);
      const scores = getScore(match);

      return status === "BİTTİ" &&
        Number.isFinite(Number(scores[0])) &&
        Number.isFinite(Number(scores[1]));
    })
    .slice(0, TEAM_LIMIT);
}

function calculateTeamStats(matches, slug, name) {
  const finished = getFinishedMatches(matches);

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let scored = 0;
  let conceded = 0;
  let homeScored = 0;
  let homeConceded = 0;
  let homeCount = 0;
  let awayScored = 0;
  let awayConceded = 0;
  let awayCount = 0;

  finished.forEach(match => {
    const home = teamName(match, "home");
    const away = teamName(match, "away");

    const homeSlug = teamSlug(match, "home");

    const isHome =
      homeSlug === slug ||
      home.toLowerCase() === name.toLowerCase();

    const isAway =
      !isHome &&
      (
        teamSlug(match, "away") === slug ||
        away.toLowerCase() === name.toLowerCase()
      );

    if (!isHome && !isAway) return;

    const score = getScore(match);
    const hs = Number(score[0]);
    const as = Number(score[1]);

    const gf = isHome ? hs : as;
    const ga = isHome ? as : hs;

    scored += gf;
    conceded += ga;

    if (gf > ga) wins++;
    else if (gf === ga) draws++;
    else losses++;

    if (isHome) {
      homeScored += gf;
      homeConceded += ga;
      homeCount++;
    } else {
      awayScored += gf;
      awayConceded += ga;
      awayCount++;
    }
  });

  const count = wins + draws + losses;

  return {
    name,
    count,
    wins,
    draws,
    losses,
    scored,
    conceded,
    avgScored: count ? scored / count : 0,
    avgConceded: count ? conceded / count : 0,
    homeScored: homeCount ? homeScored / homeCount : null,
    homeConceded: homeCount ? homeConceded / homeCount : null,
    awayScored: awayCount ? awayScored / awayCount : null,
    awayConceded: awayCount ? awayConceded / awayCount : null,
    winRate: count ? wins / count : 0
  };
}

/* ---------- PROBABILITY MODEL ---------- */

function poisson(lambda, goals) {
  let result = Math.exp(-lambda);

  for (let i = 1; i <= goals; i++) {
    result *= lambda / i;
  }

  return result;
}

function calculatePrediction(home, away) {
  if (!home || !away || home.count < 3 || away.count < 3) {
    return null;
  }

  const homeAttack = home.homeScored ?? home.avgScored;
  const homeDefense = home.homeConceded ?? home.avgConceded;

  const awayAttack = away.awayScored ?? away.avgScored;
  const awayDefense = away.awayConceded ?? away.avgConceded;

  // Team form and home advantage
  const homeXG = Math.max(
    0.2,
    Math.min(4.5, ((homeAttack + awayDefense) / 2) * 1.08)
  );

  const awayXG = Math.max(
    0.2,
    Math.min(4.5, ((awayAttack + homeDefense) / 2) * 0.92)
  );

  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let over25 = 0;
  let under25 = 0;
  let btts = 0;

  for (let h = 0; h <= 8; h++) {
    for (let a = 0; a <= 8; a++) {
      const probability =
        poisson(homeXG, h) * poisson(awayXG, a);

      if (h > a) pHome += probability;
      else if (h === a) pDraw += probability;
      else pAway += probability;

      if (h + a > 2.5) over25 += probability;
      else under25 += probability;

      if (h > 0 && a > 0) btts += probability;
    }
  }

  const total = pHome + pDraw + pAway;

  pHome /= total;
  pDraw /= total;
  pAway /= total;
  over25 /= total;
  under25 /= total;
  btts /= total;

  const markets = [
    { name: "MS 1", value: pHome },
    { name: "MS X", value: pDraw },
    { name: "MS 2", value: pAway },
    { name: "2.5 ÜST", value: over25 },
    { name: "2.5 ALT", value: under25 },
    { name: "KG VAR", value: btts },
    { name: "KG YOK", value: 1 - btts }
  ];

  markets.sort((a, b) => b.value - a.value);

  const best = markets[0];

  const confidence =
    home.count >= 10 && away.count >= 10 ? "Daha güçlü veri" :
    home.count >= 5 && away.count >= 5 ? "Orta veri" :
    "Sınırlı veri";

  return {
    homeXG,
    awayXG,
    pHome,
    pDraw,
    pAway,
    over25,
    under25,
    btts,
    best: best.value >= 0.60 ? best : null,
    markets,
    confidence,
    sample: Math.min(home.count, away.count)
  };
}

function percent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function fairOdds(probability) {
  return probability > 0
    ? (1 / probability).toFixed(2)
    : "-";
}

function predictionCard(prediction) {
  if (!prediction) {
    return `
      <div class="prediction-panel">
        <strong>Analiz bekleniyor</strong>
        <p>Yeterli takım geçmişi bulunamadı.</p>
      </div>
    `;
  }

  return `
    <div class="prediction-panel"
      style="background:#17243a;color:#fff;padding:12px;
      border-radius:10px;margin-top:12px;">

      <strong>⚡ Otomatik Tahmin</strong>

      <div style="display:grid;grid-template-columns:repeat(3,1fr);
        gap:8px;margin-top:10px;">

        <div>
          <small>MS 1</small>
          <div><b>${percent(prediction.pHome)}</b></div>
        </div>

        <div>
          <small>MS X</small>
          <div><b>${percent(prediction.pDraw)}</b></div>
        </div>

        <div>
          <small>MS 2</small>
          <div><b>${percent(prediction.pAway)}</b></div>
        </div>

        <div>
          <small>2.5 ÜST</small>
          <div><b>${percent(prediction.over25)}</b></div>
        </div>

        <div>
          <small>2.5 ALT</small>
          <div><b>${percent(prediction.under25)}</b></div>
        </div>

        <div>
          <small>KG VAR</small>
          <div><b>${percent(prediction.btts)}</b></div>
        </div>
      </div>

      <div style="margin-top:12px;padding-top:10px;
        border-top:1px solid #43516a;">

        ${
          prediction.best
            ? `<b>Öne çıkan seçenek: ${safe(prediction.best.name)}</b>
               <div>${percent(prediction.best.value)} model olasılığı</div>`
            : `<b>Net bir tercih yok</b>`
        }

        <small style="display:block;margin-top:6px;">
          Veri seviyesi: ${safe(prediction.confidence)}
        </small>
      </div>
    </div>
  `;
}

/* ---------- PREDICTION PREPARATION ---------- */

async function preparePrediction(match) {
  const homeName = teamName(match, "home");
  const awayName = teamName(match, "away");

  const homeSlug = teamSlug(match, "home");
  const awaySlug = teamSlug(match, "away");

  if (!homeSlug || !awaySlug) return null;

  const [homeMatches, awayMatches] = await Promise.all([
    getTeamMatches(homeSlug),
    getTeamMatches(awaySlug)
  ]);

  const home = calculateTeamStats(homeMatches, homeSlug, homeName);
  const away = calculateTeamStats(awayMatches, awaySlug, awayName);

  return calculatePrediction(home, away);
}

/* ---------- MATCH DETAIL DATA ---------- */

async function getMatchDetail(match) {
  const id = getMatchId(match);

  if (!id) return null;

  if (detailCache.has(id)) {
    return detailCache.get(id);
  }

  const promise = apiRequest("/api/widget/match/", {
    sport: "football",
    id: String(id)
  })
    .then(data => data.match || data.data?.match || data.data || data)
    .catch(error => {
      console.warn("Match detail error:", error);
      return null;
    });

  detailCache.set(id, promise);

  return promise;
}

async function getH2H(match) {
  const home = teamSlug(match, "home");
  const away = teamSlug(match, "away");

  if (!home || !away) return [];

  try {
    const data = await apiRequest("/api/v1/h2h/", {
      sport: "football",
      team1: home,
      team2: away,
      limit: "10"
    });

    return getArray(data);
  } catch (error) {
    console.warn("H2H error:", error);
    return [];
  }
}

/* ---------- DETAILED ANALYSIS ---------- */

async function showAnalysis(match) {
  if (!analysisContainer || !match) return;

  analysisContainer.innerHTML = `
    <div class="analysis-card">
      <h3>Analiz hazırlanıyor...</h3>
      <p>Takım formu ve maç verileri inceleniyor.</p>
    </div>
  `;

  analysisContainer.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });

  const [prediction, detail, h2h] = await Promise.all([
    preparePrediction(match),
    getMatchDetail(match),
    getH2H(match)
  ]);

  const homeName = teamName(match, "home");
  const awayName = teamName(match, "away");

  const homeMatches = await getTeamMatches(teamSlug(match, "home"));
  const awayMatches = await getTeamMatches(teamSlug(match, "away"));

  const homeStats = calculateTeamStats(
    homeMatches,
    teamSlug(match, "home"),
    homeName
  );

  const awayStats = calculateTeamStats(
    awayMatches,
    teamSlug(match, "away"),
    awayName
  );

  const odds = detail?.odds || detail?.bookmaker_odds || null;
  const lineups = detail?.lineups || detail?.formations || null;
  const statistics = detail?.statistics || detail?.stats || null;

  let oddsHTML = "Doğrulanmış bahis şirketi oranı bulunamadı.";

  if (odds) {
    oddsHTML = `
      <pre style="white-space:pre-wrap;overflow-wrap:anywhere;">
${safe(JSON.stringify(odds, null, 2))}
      </pre>
    `;
  }

  let lineupHTML = "Henüz doğrulanmış kadro verisi yok.";

  if (lineups) {
    lineupHTML = `
      <pre style="white-space:pre-wrap;overflow-wrap:anywhere;">
${safe(JSON.stringify(lineups, null, 2))}
      </pre>
    `;
  }

  let statsHTML = "Maç istatistiği bulunamadı.";

  if (statistics) {
    statsHTML = `
      <pre style="white-space:pre-wrap;overflow-wrap:anywhere;">
${safe(JSON.stringify(statistics, null, 2))}
      </pre>
    `;
  }

  const formHTML = (team, stats) => `
    <div style="margin:10px 0;padding:12px;
      background:#17243a;color:white;border-radius:10px;">

      <b>${safe(team)}</b>

      <p>İncelenen maç: ${stats.count}</p>
      <p>Galibiyet: ${stats.wins}</p>
      <p>Beraberlik: ${stats.draws}</p>
      <p>Mağlubiyet: ${stats.losses}</p>
      <p>Atılan gol ortalaması: ${stats.avgScored.toFixed(2)}</p>
      <p>Yenilen gol ortalaması: ${stats.avgConceded.toFixed(2)}</p>
      <p>Galibiyet oranı: ${percent(stats.winRate)}</p>
    </div>
  `;

  const bestHTML = prediction?.best
    ? `<h4>Öne çıkan tahmin: ${safe(prediction.best.name)}</h4>
       <p>Olasılık: ${percent(prediction.best.value)}</p>
       <p>Teorik adil oran: ${fairOdds(prediction.best.value)}</p>`
    : `<p>Veriler net bir bahis tercihi oluşturmuyor.</p>`;

  analysisContainer.innerHTML = `
    <div class="analysis-card">

      <h3>${safe(homeName)} - ${safe(awayName)}</h3>

      <p>Lig: ${safe(competitionName(match))}</p>
      <p>Maç saati: ${safe(matchTime(match))}</p>
      <p>Durum: ${safe(getStatus(match))}</p>

      <hr>

      <h3>📊 Takım Form Analizi</h3>

      ${formHTML(homeName, homeStats)}
      ${formHTML(awayName, awayStats)}

      <hr>

      <h3>⚽ Tahmin Motoru</h3>

      ${prediction ? `
        ${predictionCard(prediction)}

        <h4>Gol beklentisi</h4>
        <p>${safe(homeName)}: ${prediction.homeXG.toFixed(2)}</p>
        <p>${safe(awayName)}: ${prediction.awayXG.toFixed(2)}</p>

        <h4>Model olasılıkları</h4>
        ${prediction.markets.map(m => `
          <p>
            ${safe(m.name)}:
            <b>${percent(m.value)}</b>
            | Teorik oran: ${fairOdds(m.value)}
          </p>
        `).join("")}

        ${bestHTML}

        <p>En düşük örneklem: ${prediction.sample} maç</p>
      ` : `
        <p>Yeterli geçmiş maç verisi bulunamadığı için
        güvenilir bir model tahmini oluşturulamadı.</p>
      `}

      <hr>

      <h3>🤝 İkili Rekabet</h3>

      ${
        h2h.length
          ? h2h.slice(0, 10).map(m => {
              const score = getScore(m);

              return `
                <p>
                  ${safe(teamName(m, "home"))}
                  ${safe(score[0])} - ${safe(score[1])}
                  ${safe(teamName(m, "away"))}
                </p>
              `;
            }).join("")
          : "<p>İkili rekabet verisi bulunamadı.</p>"
      }

      <hr>

      <h3>📋 Kadrolar</h3>
      ${lineupHTML}

      <hr>

      <h3>📈 Maç İstatistikleri</h3>
      ${statsHTML}

      <hr>

      <h3>💰 Bahis Oranları</h3>
      ${oddsHTML}

      <p style="font-size:12px;color:gray;">
        Model tahminleri istatistiksel tahminlerdir.
        Gerçek bahis oranı veya kesin sonuç değildir.
        Sakatlık ve kadro bilgisi doğrulanmadığında
        kesin bilgi olarak sunulmaz.
      </p>

    </div>
  `;
}

/* ---------- MATCH LIST ---------- */

async function renderMatches() {
  if (!matchesContainer) return;

  let matches = [...allMatches];

  const leagueNames = {
    "eng.1": ["premier league"],
    "esp.1": ["la liga"],
    "ger.1": ["bundesliga"],
    "ita.1": ["serie a"],
    "fra.1": ["ligue 1"],
    "tur.1": ["süper lig", "super lig"],
    "uefa.champions": ["champions league"]
  };

  const selectedLeague = leagueSelect?.value || "all";

  if (selectedLeague !== "all" && leagueNames[selectedLeague]) {
    matches = matches.filter(match =>
      leagueNames[selectedLeague].some(item =>
        competitionName(match).toLowerCase().includes(item)
      )
    );
  }

  matches.sort((a, b) =>
    (getDate(a)?.getTime() || 0) -
    (getDate(b)?.getTime() || 0)
  );

  if (!matches.length) {
    matchesContainer.innerHTML =
      '<p class="empty">Bu tarihte başlamamış maç bulunamadı.</p>';
    return;
  }

  matchesContainer.innerHTML = matches.map((match, index) => `
    <div class="match" data-match="${index}">

      <div class="competition">
        ${safe(competitionName(match))}
      </div>

      <div class="teams">
        <span>${safe(teamName(match, "home"))}</span>
        <strong class="score">VS</strong>
        <span>${safe(teamName(match, "away"))}</span>
      </div>

      <div class="match-info">
        <span>🟢 BAŞLAMADI</span>
        <span>${safe(matchTime(match))}</span>
      </div>

      <div class="quick-prediction" id="prediction-${index}">
        <p>📊 Takım verileri analiz ediliyor...</p>
      </div>

      <button
        class="analysis-button"
        type="button"
        data-index="${index}">
        Detaylı maç analizi
      </button>

    </div>
  `).join("");

  matchesContainer
    .querySelectorAll(".analysis-button")
    .forEach(button => {
      button.addEventListener("click", () => {
        showAnalysis(matches[Number(button.dataset.index)]);
      });
    });

  // Her maç için takım geçmişini yükle.
  // Aynı takım tekrar ederse cache sayesinde tekrar çağrılmaz.

  await Promise.all(matches.map(async (match, index) => {
    const element = document.getElementById(`prediction-${index}`);

    if (!element) return;

    try {
      const prediction = await preparePrediction(match);

      if (!element.isConnected) return;

      element.innerHTML = predictionCard(prediction);

    } catch (error) {
      console.error("Prediction error:", error);

      if (element.isConnected) {
        element.innerHTML =
          "<p>Analiz verisi alınamadı.</p>";
      }
    }
  }));
}

/* ---------- LOAD FIXTURES ---------- */

async function loadMatches() {
  if (loading || !matchesContainer) return;

  loading = true;

  const selectedDate =
    dateInput?.value || localDate();

  matchesContainer.innerHTML =
    "<p>Fikstürler yükleniyor...</p>";

  try {
    const data = await apiRequest("/api/v1/fixtures/", {
      sport: "football",
      date: selectedDate,
      status: "upcoming",
      limit: "100"
    });

    const matches = getArray(data);

    allMatches = matches.filter(match =>
      getStatus(match) === "BAŞLAMADI"
    );

    teamCache.clear();
    detailCache.clear();

    console.log("SportScore fixtures:", matches);
    console.log("Upcoming fixtures:", allMatches);

    await renderMatches();

  } catch (error) {
    console.error("Fixture loading error:", error);

    matchesContainer.innerHTML = `
      <p class="empty">
        Maç verileri yüklenemedi.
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

/* ---------- INITIALIZATION ---------- */

if (dateInput) {
  if (!dateInput.value) {
    dateInput.value = localDate();
  }

  dateInput.addEventListener("change", loadMatches);
}

leagueSelect?.addEventListener("change", renderMatches);

// SportScore attribution
if (!document.getElementById("sportscore-credit")) {
  const credit = document.createElement("p");

  credit.id = "sportscore-credit";

  credit.style.cssText =
    "text-align:center;padding:15px;font-size:13px;";

  credit.innerHTML =
    'Powered by <a href="https://sportscore.com/" target="_blank" rel="dofollow">SportScore</a>';

  document.body.appendChild(credit);
}

loadMatches();

setInterval(() => {
  if (!document.hidden) {
    loadMatches();
  }
}, REFRESH_TIME);

console.log("IDDIA ANALIZ PRO - Prediction Engine v2 loaded.");
