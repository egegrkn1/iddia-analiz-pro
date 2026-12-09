
"use strict";

/* =========================================
   IDDIA ANALIZ PRO - FULL APP
   Data: SportScore Public API
========================================= */

const API = "https://sportscore.com";
const TEAM_LIMIT = 20;
const FIXTURE_LIMIT = 100;

const matchesContainer = document.getElementById("matches");
const analysisContainer = document.getElementById("analysis");
const dateInput = document.getElementById("matchDate");
const leagueSelect = document.getElementById("league");

let allMatches = [];
let teamCache = new Map();
let detailCache = new Map();
let analyzedPredictions = new Map();
let loading = false;

const $ = (selector, root = document) => root.querySelector(selector);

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

function getArray(data) {
  if (Array.isArray(data)) return data;

  const candidates = [
    data?.matches,
    data?.fixtures,
    data?.events,
    data?.team?.matches,
    data?.data?.matches,
    data?.data?.fixtures,
    data?.data?.events,
    data?.data?.team?.matches,
    data?.result?.matches,
    data?.result?.fixtures
  ];

  return candidates.find(Array.isArray) || [];
}

function getTeam(match, side) {
  return side === "home"
    ? match.home || match.home_team || match.teams?.home
    : match.away || match.away_team || match.teams?.away;
}

function teamName(match, side) {
  const team = getTeam(match, side);

  if (team && typeof team === "object") {
    return team.name || team.display_name || "Bilinmiyor";
  }

  return team || "Bilinmiyor";
}

function teamSlug(match, side) {
  const team = getTeam(match, side);

  if (team && typeof team === "object") {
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
  const value = match.competition || match.league || match.tournament;

  if (value && typeof value === "object") {
    return value.name || "Futbol";
  }

  return value || "Futbol";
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

  const date = typeof value === "number"
    ? new Date(value < 1000000000000 ? value * 1000 : value)
    : new Date(value);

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
  const raw = [
    match.status?.name,
    match.status?.short,
    match.status,
    match.status_text,
    match.state
  ].filter(Boolean).join(" ").toLowerCase();

  if (
    raw.includes("live") ||
    raw.includes("progress") ||
    raw.includes("half") ||
    raw.includes("in play") ||
    raw === "1h" ||
    raw === "2h" ||
    raw === "ht"
  ) return "CANLI";

  if (
    raw.includes("finish") ||
    raw.includes("ended") ||
    raw.includes("completed") ||
    raw === "ft" ||
    raw === "aet"
  ) return "BİTTİ";

  if (
    raw.includes("upcoming") ||
    raw.includes("scheduled") ||
    raw.includes("not started") ||
    raw.includes("not_started") ||
    raw === "ns" ||
    raw === "timed"
  ) return "BAŞLAMADI";

  const date = getDate(match);

  if (date && date.getTime() > Date.now()) {
    return "BAŞLAMADI";
  }

  const score = getScore(match);

  if (
    score[0] !== "-" &&
    score[1] !== "-" &&
    date &&
    date.getTime() < Date.now()
  ) return "BİTTİ";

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

function isFinished(match) {
  const score = getScore(match);

  return getStatus(match) === "BİTTİ" &&
    score[0] !== "-" &&
    score[1] !== "-" &&
    Number.isFinite(Number(score[0])) &&
    Number.isFinite(Number(score[1]));
}

function percent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function fairOdds(probability) {
  return probability > 0 ? (1 / probability).toFixed(2) : "-";
}

/* =========================================
   API
========================================= */

async function apiRequest(path, params = {}) {
  const query = new URLSearchParams(params);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${API}${path}?${query.toString()}`, {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`API bağlantı hatası: ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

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
      console.warn("Takım verisi alınamadı:", slug, error);
      return [];
    });

  teamCache.set(slug, promise);
  return promise;
}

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
      console.warn("Maç detay verisi alınamadı:", error);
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

    return getArray(data).filter(isFinished);
  } catch (error) {
    console.warn("İkili rekabet verisi alınamadı:", error);
    return [];
  }
}

/* =========================================
   TAKIM İSTATİSTİKLERİ
========================================= */

function calculateTeamStats(matches, slug, name) {
  const finished = matches.filter(isFinished).slice(0, TEAM_LIMIT);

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
    const homeName = teamName(match, "home");
    const awayName = teamName(match, "away");

    const isHome =
      teamSlug(match, "home") === slug ||
      homeName.toLowerCase() === name.toLowerCase();

    const isAway =
      !isHome &&
      (
        teamSlug(match, "away") === slug ||
        awayName.toLowerCase() === name.toLowerCase()
      );

    if (!isHome && !isAway) return;

    const score = getScore(match);
    const hs = Number(score[0]);
    const as = Number(score[1]);

    if (!Number.isFinite(hs) || !Number.isFinite(as)) return;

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

/* =========================================
   TAHMİN MOTORU - POISSON
========================================= */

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

  const scoreList = [];

  for (let h = 0; h <= 9; h++) {
    for (let a = 0; a <= 9; a++) {
      const probability = poisson(homeXG, h) * poisson(awayXG, a);

      scoreList.push({
        score: `${h}-${a}`,
        value: probability
      });

      if (h > a) pHome += probability;
      else if (h === a) pDraw += probability;
      else pAway += probability;

      if (h + a >= 3) over25 += probability;
      else under25 += probability;

      if (h > 0 && a > 0) btts += probability;
    }
  }

  const total = pHome + pDraw + pAway;

  if (!total) return null;

  pHome /= total;
  pDraw /= total;
  pAway /= total;
  over25 /= total;
  under25 /= total;
  btts /= total;

  scoreList.sort((a, b) => b.value - a.value);

  const topScores = scoreList.slice(0, 3).map(item => ({
    score: item.score,
    value: item.value / total
  }));

  const markets = [
    { name: "MS 1", value: pHome },
    { name: "MS X", value: pDraw },
    { name: "MS 2", value: pAway },
    { name: "2.5 ÜST", value: over25 },
    { name: "2.5 ALT", value: under25 },
    { name: "KG VAR", value: btts },
    { name: "KG YOK", value: 1 - btts }
  ].sort((a, b) => b.value - a.value);

  const sample = Math.min(home.count, away.count);

  // Bu puan veri yeterliliği ve model istikrarını gösterir.
  // Bahsin kazanma ihtimali değildir.
  const sampleScore = Math.min(70, sample * 3.5);
  const modelScore = Math.min(30, Math.max(0, (markets[0].value - 0.35) * 60));
  const confidencePct = Math.round(sampleScore + modelScore);

  return {
    homeXG,
    awayXG,
    pHome,
    pDraw,
    pAway,
    over25,
    under25,
    btts,
    markets,
    best: markets[0].value >= 0.58 ? markets[0] : null,
    topScores,
    confidencePct,
    sample,
    homeStats: home,
    awayStats: away
  };
}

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

/* =========================================
   TAHMİN KARTI
========================================= */

function predictionCard(prediction) {
  if (!prediction) {
    return `
      <div class="prediction-panel">
        <b>Yeterli veri bulunamadı</b>
        <p>Takımların geçmiş maç verisi yetersiz olduğu için tahmin üretilemedi.</p>
      </div>
    `;
  }

  const scoresHTML = prediction.topScores.map(item => `
    <div style="
      background:#263852;
      padding:9px;
      border-radius:8px;
      text-align:center;
    ">
      <b style="font-size:19px;">${safe(item.score)}</b>
      <small style="display:block;">${percent(item.value)}</small>
    </div>
  `).join("");

  const marketHTML = prediction.markets.map(item => `
    <div style="
      display:flex;
      justify-content:space-between;
      gap:8px;
      padding:7px 0;
      border-bottom:1px solid #394a61;
    ">
      <span>${safe(item.name)}</span>
      <b>${percent(item.value)}</b>
    </div>
  `).join("");

  return `
    <div class="prediction-panel" style="
      background:#17243a;
      color:#fff;
      padding:14px;
      border-radius:12px;
      margin-top:12px;
    ">
      <h3 style="margin-top:0;">⚡ Maç Tahmini</h3>

      <h4>🎯 En olası kesin skorlar</h4>
      <div style="
        display:grid;
        grid-template-columns:repeat(3,1fr);
        gap:7px;
      ">
        ${scoresHTML}
      </div>

      <h4 style="margin-top:18px;">Maç sonucu ve gol tahminleri</h4>
      <div style="
        display:grid;
        grid-template-columns:repeat(3,1fr);
        gap:10px;
      ">
        <div><small>MS 1</small><br><b>${percent(prediction.pHome)}</b></div>
        <div><small>MS X</small><br><b>${percent(prediction.pDraw)}</b></div>
        <div><small>MS 2</small><br><b>${percent(prediction.pAway)}</b></div>
        <div><small>2.5 ÜST</small><br><b>${percent(prediction.over25)}</b></div>
        <div><small>2.5 ALT</small><br><b>${percent(prediction.under25)}</b></div>
        <div><small>KG VAR</small><br><b>${percent(prediction.btts)}</b></div>
      </div>

      <h4 style="margin-top:18px;">Tüm model seçenekleri</h4>
      ${marketHTML}

      <div style="
        margin-top:14px;
        padding:12px;
        background:#263852;
        border-radius:8px;
      ">
        ${
          prediction.best
            ? `<b>Öne çıkan seçenek: ${safe(prediction.best.name)}</b>
               <p>Model olasılığı: ${percent(prediction.best.value)}</p>
               <p>Teorik adil oran: ${fairOdds(prediction.best.value)}</p>`
            : `<b>Net bir seçenek bulunamadı.</b>
               <p>Modelde yeterince güçlü bir tercih oluşmadı.</p>`
        }

        <hr style="border-color:#53647b;">

        <b>Veri güven puanı: ${prediction.confidencePct}/100</b>
        <p>İncelenen en düşük takım örneklemi: ${prediction.sample} maç</p>
        <small>
          Bu puan veri yeterliliğini gösterir; bahis kazanma yüzdesi veya garanti değildir.
        </small>
      </div>
    </div>
  `;
}

/* =========================================
   MAÇ ANALİZİ
========================================= */

function formHTML(team, stats) {
  return `
    <div style="
      margin:10px 0;
      padding:12px;
      background:#17243a;
      color:white;
      border-radius:10px;
    ">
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
}

async function showAnalysis(match) {
  if (!analysisContainer || !match) return;

  analysisContainer.innerHTML = `
    <div class="analysis-card">
      <h3>Analiz hazırlanıyor...</h3>
      <p>Takım geçmişi, gol ortalamaları ve karşılaşma verileri inceleniyor.</p>
    </div>
  `;

  analysisContainer.scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });

  const homeName = teamName(match, "home");
  const awayName = teamName(match, "away");

  const [prediction, detail, h2h, homeMatches, awayMatches] =
    await Promise.all([
      preparePrediction(match),
      getMatchDetail(match),
      getH2H(match),
      getTeamMatches(teamSlug(match, "home")),
      getTeamMatches(teamSlug(match, "away"))
    ]);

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

  const oddsHTML = odds
    ? `<pre style="white-space:pre-wrap;overflow-wrap:anywhere;">${safe(JSON.stringify(odds, null, 2))}</pre>`
    : "<p>API üzerinden doğrulanmış bahis oranı bulunamadı.</p>";

  const lineupHTML = lineups
    ? `<pre style="white-space:pre-wrap;overflow-wrap:anywhere;">${safe(JSON.stringify(lineups, null, 2))}</pre>`
    : "<p>Doğrulanmış ilk 11 veya kadro verisi bulunamadı.</p>";

  const h2hHTML = h2h.length
    ? h2h.slice(0, 10).map(item => {
        const score = getScore(item);
        return `
          <p>
            ${safe(teamName(item, "home"))}
            <b>${safe(score[0])} - ${safe(score[1])}</b>
            ${safe(teamName(item, "away"))}
          </p>
        `;
      }).join("")
    : "<p>İkili rekabet verisi bulunamadı.</p>";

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
      ${
        prediction
          ? `
            ${predictionCard(prediction)}
            <h4>Gol beklentisi (xG)</h4>
            <p>${safe(homeName)}: ${prediction.homeXG.toFixed(2)}</p>
            <p>${safe(awayName)}: ${prediction.awayXG.toFixed(2)}</p>
          `
          : `<p>Yeterli geçmiş maç verisi bulunamadığı için tahmin oluşturulamadı.</p>`
      }

      <hr>

      <h3>🤝 İkili Rekabet</h3>
      ${h2hHTML}

      <hr>

      <h3>👥 Kadro ve İlk 11</h3>
      ${lineupHTML}

      <hr>

      <h3>💰 Bahis Oranları</h3>
      ${oddsHTML}

      <p style="font-size:12px;opacity:.75;">
        Kadro, sakatlık ve oran bilgileri yalnızca veri kaynağında mevcutsa gösterilir.
        Tahminler istatistiksel model çıktısıdır, kesin sonuç değildir.
      </p>
    </div>
  `;
}

/* =========================================
   KUPON OLUŞTURMA
========================================= */

function renderCoupons() {
  let box = document.getElementById("coupon-area");

  if (!box) {
    box = document.createElement("section");
    box.id = "coupon-area";
    matchesContainer.parentNode.insertBefore(
      box,
      matchesContainer.nextSibling
    );
  }

  const choices = Array.from(analyzedPredictions.values())
    .filter(item => item.prediction && item.prediction.best)
    .sort((a, b) =>
      b.prediction.best.value - a.prediction.best.value
    )
    .slice(0, 3);

  if (!choices.length) {
    box.innerHTML = `
      <div class="analysis-card" style="
        margin-top:18px;
        padding:14px;
        border-radius:12px;
      ">
        <h2>🎟️ Günün Kuponu</h2>
        <p>Şu anda kupona alınabilecek yeterince güçlü bir model seçeneği bulunamadı.</p>
        <small>Yeni maçlar veya daha fazla geçmiş veri geldiğinde tekrar değerlendirilir.</small>
      </div>
    `;
    return;
  }

  const combined = choices.reduce(
    (total, item) => total * item.prediction.best.value,
    1
  );

  const couponHTML = choices.map((item, index) => {
    const match = item.match;
    const prediction = item.prediction;

    return `
      <div style="
        background:#17243a;
        color:#fff;
        padding:12px;
        border-radius:9px;
        margin:10px 0;
      ">
        <b>${index + 1}. ${safe(teamName(match, "home"))}
          - ${safe(teamName(match, "away"))}</b>
        <p>${safe(prediction.best.name)}</p>
        <p>Model olasılığı: ${percent(prediction.best.value)}</p>
        <p>Veri güven puanı: ${prediction.confidencePct}/100</p>
        <button type="button" class="coupon-analysis-button"
          data-match-index="${safe(match.__appIndex)}">
          Maç analizini aç
        </button>
      </div>
    `;
  }).join("");

  box.innerHTML = `
    <div class="analysis-card" style="
      margin-top:18px;
      padding:14px;
      border-radius:12px;
    ">
      <h2>🎟️ Günün Model Kuponu</h2>
      <p>Verisi bulunan maçlardan öne çıkan seçenekler:</p>
      ${couponHTML}

      <div style="
        padding:12px;
        background:#263852;
        color:white;
        border-radius:9px;
        margin-top:12px;
      ">
        <b>Birleşik teorik model olasılığı: ${percent(combined)}</b>
        <p>
          Bu hesap, seçim olasılıklarının bağımsız olduğu varsayımıyla yapılır.
          Gerçek kupon kazanma ihtimali değildir.
        </p>
      </div>
    </div>
  `;

  box.querySelectorAll(".coupon-analysis-button").forEach(button => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.matchIndex);
      const match = allMatches[index];
      if (match) showAnalysis(match);
    });
  });
}

/* =========================================
   MAÇ LİSTESİ
========================================= */

function matchCard(match, index, prediction) {
  const home = teamName(match, "home");
  const away = teamName(match, "away");

  const homeLogo =
    match.home_logo ||
    match.home_team?.logo ||
    match.teams?.home?.logo ||
    "";

  const awayLogo =
    match.away_logo ||
    match.away_team?.logo ||
    match.teams?.away?.logo ||
    "";

  const score = getScore(match);

  const scoreText = getStatus(match) === "BİTTİ" ||
    getStatus(match) === "CANLI"
      ? `${safe(score[0])} - ${safe(score[1])}`
      : safe(matchTime(match));

  const scoreHTML = prediction?.topScores?.length
    ? `<p style="font-size:13px;">Skor tahmini: <b>${prediction.topScores.map(x => safe(x.score)).join(" / ")}</b></p>`
    : `<p style="font-size:13px;">Skor tahmini için veri yetersiz.</p>`;

  return `
    <article class="match-card" style="
      background:#17243a;
      color:white;
      padding:13px;
      border-radius:12px;
      margin:10px 0;
    ">
      <div style="font-size:12px;opacity:.75;">
        ${safe(competitionName(match))} · ${safe(getStatus(match))}
      </div>

      <div style="
        display:grid;
        grid-template-columns:1fr auto 1fr;
        align-items:center;
        gap:8px;
        margin:12px 0;
      ">
        <div style="text-align:center;">
          ${homeLogo ? `<img src="${safe(homeLogo)}" alt="" style="width:32px;height:32px;object-fit:contain;" onerror="this.style.display='none'">` : ""}
          <b style="display:block;">${safe(home)}</b>
        </div>

        <div style="font-size:17px;font-weight:bold;">${scoreText}</div>

        <div style="text-align:center;">
          ${awayLogo ? `<img src="${safe(awayLogo)}" alt="" style="width:32px;height:32px;object-fit:contain;" onerror="this.style.display='none'">` : ""}
          <b style="display:block;">${safe(away)}</b>
        </div>
      </div>

      ${scoreHTML}

      ${
        prediction
          ? `<p style="font-size:13px;">
              Veri güven puanı: <b>${prediction.confidencePct}/100</b>
            </p>`
          : `<p style="font-size:13px;">Tahmin için yeterli geçmiş veri yok.</p>`
      }

      <button type="button" class="analyze-button" data-index="${index}">
        Detaylı analiz yap
      </button>
    </article>
  `;
}

async function renderMatches(matches) {
  analyzedPredictions.clear();

  if (!matches.length) {
    matchesContainer.innerHTML = `
      <div class="empty">
        Seçilen tarihte başlamamış maç bulunamadı.
      </div>
    `;
    renderCoupons();
    return;
  }

  matchesContainer.innerHTML = `
    <div class="empty">Maçlar analiz ediliyor...</div>
  `;

  const results = new Array(matches.length);
  let cursor = 0;

  async function worker() {
    while (cursor < matches.length) {
      const index = cursor++;
      const match = matches[index];

      try {
        const prediction = await preparePrediction(match);

        results[index] = prediction;

        if (prediction) {
          match.__appIndex = index;
          analyzedPredictions.set(index, { match, prediction });
        }
      } catch (error) {
        console.warn("Maç analizi başarısız:", error);
        results[index] = null;
      }
    }
  }

  const workerCount = Math.min(4, matches.length);

  await Promise.all(
    Array.from({ length: workerCount }, () => worker())
  );

  matchesContainer.innerHTML = matches.map((match, index) =>
    matchCard(match, index, results[index])
  ).join("");

  matchesContainer.querySelectorAll(".analyze-button").forEach(button => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.index);
      showAnalysis(matches[index]);
    });
  });

  renderCoupons();
}

/* =========================================
   FİKSTÜR YÜKLEME
========================================= */

function filterLeague(matches) {
  const selected = leagueSelect?.value || "all";

  if (selected === "all") return matches;

  const names = {
    "eng.1": ["premier league", "england"],
    "esp.1": ["la liga", "spain"],
    "ger.1": ["bundesliga", "germany"],
    "ita.1": ["serie a", "italy"],
    "tur.1": ["süper lig", "super lig", "turkey"],
    "uefa.champions": ["champions league", "uefa champions"]
  };

  const keywords = names[selected] || [selected.toLowerCase()];

  return matches.filter(match => {
    const league = competitionName(match).toLowerCase();
    return keywords.some(word => league.includes(word));
  });
}

async function loadMatches() {
  if (loading) return;

  loading = true;

  if (matchesContainer) {
    matchesContainer.innerHTML = `
      <div class="empty">⚽ Maçlar yükleniyor...</div>
    `;
  }

  if (analysisContainer) {
    analysisContainer.innerHTML = "Analiz etmek istediğin maçı seç.";
  }

  try {
    const selectedDate = dateInput?.value || localDate();

    const data = await apiRequest("/api/v1/fixtures/", {
      sport: "football",
      date: selectedDate,
      status: "upcoming",
      limit: String(FIXTURE_LIMIT)
    });

    const fixtures = getArray(data);

    allMatches = fixtures
      .filter(match => getStatus(match) === "BAŞLAMADI")
      .sort((a, b) => {
        const da = getDate(a)?.getTime() || 0;
        const db = getDate(b)?.getTime() || 0;
        return da - db;
      });

    allMatches = filterLeague(allMatches);

    if (!allMatches.length) {
      matchesContainer.innerHTML = `
        <div class="empty">
          Bu tarihte başlamamış maç bulunamadı.
          Tarihi değiştirebilir veya yenileyebilirsin.
        </div>
      `;
      renderCoupons();
      return;
    }

    await renderMatches(allMatches);

  } catch (error) {
    console.error("Maçlar yüklenemedi:", error);

    matchesContainer.innerHTML = `
      <div class="empty">
        <b>Veri bağlantısı kurulamadı.</b>
        <p>${safe(error.message)}</p>
        <p>Biraz sonra tekrar yenilemeyi dene.</p>
      </div>
    `;

  } finally {
    loading = false;
  }
}

/* =========================================
   BAŞLAT
========================================= */

if (dateInput) {
  dateInput.value = localDate();
  dateInput.addEventListener("change", () => {
    teamCache.clear();
    detailCache.clear();
    loadMatches();
  });
}

if (leagueSelect) {
  leagueSelect.addEventListener("change", () => {
    teamCache.clear();
    detailCache.clear();
    loadMatches();
  });
}

window.loadMatches = loadMatches;

loadMatches();

