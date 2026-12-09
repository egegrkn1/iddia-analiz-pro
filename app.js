
/* ==========================================
   IDDIA ANALIZ PRO - APP.JS
   SportScore API - Football Prediction Engine
========================================== */

const API = "https://sportscore.com/api";
const $ = (id) => document.getElementById(id);

let allMatches = [];
const teamCache = new Map();

const today = new Date();
const localDate = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, "0"),
  String(today.getDate()).padStart(2, "0")
].join("-");

if ($("matchDate")) {
  $("matchDate").value = localDate;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function normalize(value) {
  return String(value || "")
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function getDate(date) {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

async function apiGet(url) {
  const response = await fetch(url, {
    method: "GET",
    headers: { "Accept": "application/json" }
  });

  if (!response.ok) {
    throw new Error("API hatası: HTTP " + response.status);
  }

  return await response.json();
}

function getMatches(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.matches)) return data.matches;
  if (Array.isArray(data?.data?.matches)) return data.data.matches;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.results)) return data.results;
  return [];
}

function isUpcoming(match) {
  const status = normalize(
    (match.status || "") + " " + (match.status_text || "")
  );

  if (
    status.includes("finished") ||
    status.includes("complete") ||
    status.includes("ended") ||
    status === "ft" ||
    status.includes("cancel") ||
    status.includes("postpon")
  ) return false;

  if (
    status.includes("upcoming") ||
    status.includes("not started") ||
    status.includes("scheduled")
  ) return true;

  if (match.home_score != null || match.away_score != null) {
    return false;
  }

  return false;
}

function isFinished(match) {
  const status = normalize(
    (match.status || "") + " " + (match.status_text || "")
  );

  const finishedStatus =
    status.includes("finished") ||
    status.includes("complete") ||
    status.includes("ended") ||
    status === "ft" ||
    status.includes("full time");

  const homeScore = Number(match.home_score);
  const awayScore = Number(match.away_score);

  return finishedStatus &&
    match.home_score != null &&
    match.away_score != null &&
    Number.isFinite(homeScore) &&
    Number.isFinite(awayScore);
}

function getLeagueFilter() {
  const value = $("league")?.value || "all";

  const filters = {
    "eng.1": ["premier league"],
    "esp.1": ["la liga"],
    "ger.1": ["bundesliga"],
    "ita.1": ["serie a"],
    "tur.1": ["super lig", "süper lig"],
    "uefa.champions": ["champions league"]
  };

  return filters[value] || [];
}

function renderMatches(matches) {
  const container = $("matches");
  if (!container) return;

  if (!matches.length) {
    container.innerHTML =
      '<div class="empty">Bu tarihte başlamamış maç bulunamadı.</div>';
    return;
  }

  container.innerHTML = matches.map((match, index) => {
    const home = escapeHTML(match.home);
    const away = escapeHTML(match.away);
    const competition = escapeHTML(match.competition || "Lig bilgisi yok");
    const time = escapeHTML(getDate(match.time));

    const homeLogo = match.home_logo
      ? `<img src="${escapeHTML(match.home_logo)}" alt="" width="30" height="30" style="object-fit:contain">`
      : "";

    const awayLogo = match.away_logo
      ? `<img src="${escapeHTML(match.away_logo)}" alt="" width="30" height="30" style="object-fit:contain">`
      : "";

    return `
      <div class="match">
        <div style="font-size:12px;color:#39d98a;margin-bottom:12px">
          ${competition}
        </div>

        <div class="teams">
          <div style="display:flex;align-items:center;gap:8px">
            ${homeLogo}
            <span>${home}</span>
          </div>
          <span style="color:#93a4bc">VS</span>
          <div style="display:flex;align-items:center;gap:8px">
            <span>${away}</span>
            ${awayLogo}
          </div>
        </div>

        <div style="color:#93a4bc;font-size:12px;margin-top:12px">
          ${time}
        </div>

        <div style="display:flex;gap:8px;margin-top:15px;flex-wrap:wrap">
          <button onclick="quickPrediction(${index})">
            Hızlı Tahmin
          </button>
          <button onclick="showAnalysis(${index})"
            style="background:#26354c;color:white">
            Detaylı Analiz
          </button>
        </div>
      </div>
    `;
  }).join("");
}

async function loadMatches() {
  const container = $("matches");

  if (container) {
    container.innerHTML =
      '<div class="empty">Maçlar yükleniyor...</div>';
  }

  try {
    const date = $("matchDate")?.value || localDate;

    const url =
      `${API}/v1/fixtures/?sport=football` +
      `&date=${encodeURIComponent(date)}` +
      `&status=upcoming&limit=100`;

    const data = await apiGet(url);

    let matches = getMatches(data).filter(isUpcoming);

    const leagueFilters = getLeagueFilter();

    if (leagueFilters.length) {
      matches = matches.filter(match => {
        const competition = normalize(match.competition);
        return leagueFilters.some(item =>
          competition.includes(normalize(item))
        );
      });
    }

    matches.sort((a, b) =>
      new Date(a.time) - new Date(b.time)
    );

    allMatches = matches;
    renderMatches(allMatches);

  } catch (error) {
    console.error("Maç yükleme hatası:", error);

    if (container) {
      container.innerHTML = `
        <div class="empty">
          <strong>Maçlar yüklenemedi.</strong>
          <p>${escapeHTML(error.message)}</p>
          <button onclick="loadMatches()">Tekrar dene</button>
        </div>
      `;
    }
  }
}

/* ==========================================
   TAKIM VERİLERİ
========================================== */

async function getTeamData(slug) {
  if (!slug) return null;

  if (teamCache.has(slug)) {
    return teamCache.get(slug);
  }

  const url =
    `${API}/widget/team/?sport=football` +
    `&slug=${encodeURIComponent(slug)}` +
    `&limit=20`;

  try {
    const data = await apiGet(url);
    teamCache.set(slug, data);
    return data;
  } catch (error) {
    console.error("Takım verisi alınamadı:", slug, error);
    return null;
  }
}

function getTeamStats(data, teamName) {
  const matches = getMatches(data);

  const completed = matches
    .filter(isFinished)
    .filter(match => {
      const home = normalize(match.home);
      const away = normalize(match.away);
      const team = normalize(teamName);

      return home === team || away === team;
    })
    .sort((a, b) => new Date(b.time) - new Date(a.time))
    .slice(0, 20);

  let played = 0;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let over25 = 0;
  let btts = 0;

  const form = [];

  completed.forEach(match => {
    const isHome =
      normalize(match.home) === normalize(teamName);

    const scored = Number(
      isHome ? match.home_score : match.away_score
    );

    const conceded = Number(
      isHome ? match.away_score : match.home_score
    );

    if (!Number.isFinite(scored) || !Number.isFinite(conceded)) {
      return;
    }

    played++;
    goalsFor += scored;
    goalsAgainst += conceded;

    if (scored > conceded) {
      wins++;
      form.push("G");
    } else if (scored === conceded) {
      draws++;
      form.push("B");
    } else {
      losses++;
      form.push("M");
    }

    if (scored + conceded > 2.5) over25++;
    if (scored > 0 && conceded > 0) btts++;
  });

  return {
    played,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    avgFor: played ? goalsFor / played : 0,
    avgAgainst: played ? goalsAgainst / played : 0,
    over25: played ? over25 / played : 0,
    btts: played ? btts / played : 0,
    form: form.slice(0, 5)
  };
}

/* ==========================================
   POISSON TAHMİN MOTORU
========================================== */

function factorial(n) {
  if (n <= 1) return 1;
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

function poisson(lambda, goals) {
  return (
    Math.exp(-lambda) *
    Math.pow(lambda, goals) /
    factorial(goals)
  );
}

function calculatePrediction(homeStats, awayStats) {
  const homeAvailable = homeStats.played > 0;
  const awayAvailable = awayStats.played > 0;

  // Veri yoksa rastgele form veya skor uydurulmaz.
  // Sadece nötr lig varsayımı kullanılır ve veri eksikliği belirtilir.
  const homeAttack = homeAvailable
    ? homeStats.avgFor
    : 1.35;

  const homeDefense = homeAvailable
    ? homeStats.avgAgainst
    : 1.35;

  const awayAttack = awayAvailable
    ? awayStats.avgFor
    : 1.15;

  const awayDefense = awayAvailable
    ? awayStats.avgAgainst
    : 1.35;

  let homeLambda =
    (homeAttack + awayDefense) / 2 * 1.08;

  let awayLambda =
    (awayAttack + homeDefense) / 2 * 0.92;

  homeLambda = Math.max(0.25, Math.min(3.5, homeLambda));
  awayLambda = Math.max(0.25, Math.min(3.5, awayLambda));

  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let over25 = 0;
  let btts = 0;

  for (let h = 0; h <= 8; h++) {
    for (let a = 0; a <= 8; a++) {
      const probability =
        poisson(homeLambda, h) *
        poisson(awayLambda, a);

      if (h > a) homeWin += probability;
      else if (h === a) draw += probability;
      else awayWin += probability;

      if (h + a > 2) over25 += probability;
      if (h > 0 && a > 0) btts += probability;
    }
  }

  const total = homeWin + draw + awayWin;

  homeWin /= total;
  draw /= total;
  awayWin /= total;

  return {
    homeLambda,
    awayLambda,
    homeWin,
    draw,
    awayWin,
    over25,
    under25: 1 - over25,
    btts,
    noBtts: 1 - btts,
    dataQuality: homeStats.played > 0 && awayStats.played > 0
      ? "İki takımın geçmiş maç verisi mevcut"
      : "Eksik geçmiş maç verisi: tahmin güveni düşük"
  };
}

function percent(value) {
  return (value * 100).toFixed(1) + "%";
}

function formHTML(form) {
  if (!form.length) return "Veri yok";

  return form.map(item => {
    const color =
      item === "G" ? "#39d98a" :
      item === "B" ? "#f5c451" : "#f87171";

    return `
      <span style="
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:25px;height:25px;
        border-radius:6px;
        margin-right:4px;
        background:${color};
        color:#07170f;
        font-weight:bold">
        ${item}
      </span>
    `;
  }).join("");
}

/* ==========================================
   ANALİZ EKRANI
========================================== */

async function createAnalysis(index, quick = false) {
  const match = allMatches[index];
  const panel = $("analysis");

  if (!match || !panel) return;

  panel.innerHTML =
    '<div class="empty">Takım verileri ve tahminler hesaplanıyor...</div>';

  try {
    const homeSlug = match.home_slug;
    const awaySlug = match.away_slug;

    const [homeData, awayData] = await Promise.all([
      getTeamData(homeSlug),
      getTeamData(awaySlug)
    ]);

    const homeStats = getTeamStats(homeData, match.home);
    const awayStats = getTeamStats(awayData, match.away);

    const prediction = calculatePrediction(
      homeStats,
      awayStats
    );

    const best = [
      { name: "MS 1", value: prediction.homeWin },
      { name: "Beraberlik", value: prediction.draw },
      { name: "MS 2", value: prediction.awayWin },
      { name: "2.5 Üst", value: prediction.over25 },
      { name: "2.5 Alt", value: prediction.under25 },
      { name: "KG Var", value: prediction.btts },
      { name: "KG Yok", value: prediction.noBtts }
    ].sort((a, b) => b.value - a.value);

    const homeSquad = homeData?.squad || [];
    const awaySquad = awayData?.squad || [];

    const squadHTML = (squad) => {
      if (!squad.length) return "Kadro verisi bulunamadı.";

      const positions = {
        G: "Kaleci",
        D: "Defans",
        M: "Orta saha",
        F: "Forvet"
      };

      const counts = {};

      squad.forEach(player => {
        const position = positions[player.position_code] ||
          player.position || "Diğer";

        counts[position] = (counts[position] || 0) + 1;
      });

      return Object.entries(counts)
        .map(([position, count]) =>
          `${escapeHTML(position)}: ${count}`
        ).join(" · ");
    };

    panel.innerHTML = `
      <div style="color:#39d98a;font-weight:bold">
        ${quick ? "HIZLI TAHMİN" : "DETAYLI MAÇ ANALİZİ"}
      </div>

      <h3 style="color:white">
        ${escapeHTML(match.home)} - ${escapeHTML(match.away)}
      </h3>

      <p>${escapeHTML(match.competition || "")}</p>
      <p>${escapeHTML(getDate(match.time))}</p>

      <hr style="border-color:#26354c">

      <h3 style="color:white">1. Takım formu</h3>

      <p><strong>${escapeHTML(match.home)}</strong></p>
      ${formHTML(homeStats.form)}
      <p>
        Oynanan: ${homeStats.played} |
        Galibiyet: ${homeStats.wins} |
        Beraberlik: ${homeStats.draws} |
        Mağlubiyet: ${homeStats.losses}
      </p>
      <p>
        Atılan gol ortalaması:
        ${homeStats.played ? homeStats.avgFor.toFixed(2) : "Veri yok"}
      </p>
      <p>
        Yenilen gol ortalaması:
        ${homeStats.played ? homeStats.avgAgainst.toFixed(2) : "Veri yok"}
      </p>

      <hr style="border-color:#26354c">

      <p><strong>${escapeHTML(match.away)}</strong></p>
      ${formHTML(awayStats.form)}
      <p>
        Oynanan: ${awayStats.played} |
        Galibiyet: ${awayStats.wins} |
        Beraberlik: ${awayStats.draws} |
        Mağlubiyet: ${awayStats.losses}
      </p>
      <p>
        Atılan gol ortalaması:
        ${awayStats.played ? awayStats.avgFor.toFixed(2) : "Veri yok"}
      </p>
      <p>
        Yenilen gol ortalaması:
        ${awayStats.played ? awayStats.avgAgainst.toFixed(2) : "Veri yok"}
      </p>

      <hr style="border-color:#26354c">

      <h3 style="color:white">2. Kadro bilgileri</h3>
      <p><strong>${escapeHTML(match.home)}:</strong>
        ${squadHTML(homeSquad)}</p>
      <p><strong>${escapeHTML(match.away)}:</strong>
        ${squadHTML(awaySquad)}</p>

      <hr style="border-color:#26354c">

      <h3 style="color:white">3. Maç olasılıkları</h3>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        ${[
          ["MS 1", prediction.homeWin],
          ["X", prediction.draw],
          ["MS 2", prediction.awayWin],
          ["2.5 Üst", prediction.over25],
          ["2.5 Alt", prediction.under25],
          ["KG Var", prediction.btts],
          ["KG Yok", prediction.noBtts]
        ].map(([name, value]) => `
          <div style="
            background:#0b1526;
            border:1px solid #26354c;
            border-radius:9px;
            padding:12px">
            <div style="color:#93a4bc;font-size:12px">
              ${name}
            </div>
            <strong style="color:#39d98a;font-size:20px">
              ${percent(value)}
            </strong>
          </div>
        `).join("")}
      </div>

      <hr style="border-color:#26354c">

      <h3 style="color:white">4. Model değerlendirmesi</h3>

      <p>
        Tahmini gol beklentisi:
        ${prediction.homeLambda.toFixed(2)} -
        ${prediction.awayLambda.toFixed(2)}
      </p>

      <p>
        Modelin en yüksek olasılıklı seçimi:
        <strong style="color:#39d98a">
          ${best[0].name} (${percent(best[0].value)})
        </strong>
      </p>

      <p style="color:#f5c451">
        ${escapeHTML(prediction.dataQuality)}
      </p>

      <p style="font-size:12px;color:#93a4bc">
        Bu sonuçlar Poisson tabanlı istatistiksel tahminlerdir.
        Resmî ilk 11, sakatlık, oyuncu son 20 maç performansı,
        oran ve H2H verileri doğrulanmadıkça hesaba katılmaz.
        Kesin sonuç veya kazanç garantisi değildir.
      </p>
    `;

  } catch (error) {
    console.error("Analiz hatası:", error);

    panel.innerHTML = `
      <div class="empty">
        Analiz oluşturulamadı.
        <p>${escapeHTML(error.message)}</p>
        <button onclick="createAnalysis(${index})">
          Yeniden dene
        </button>
      </div>
    `;
  }
}

function quickPrediction(index) {
  createAnalysis(index, true);
}

function showAnalysis(index) {
  createAnalysis(index, false);
}

/* ==========================================
   SAYFA BAŞLANGICI
========================================== */

if ($("matchDate")) {
  $("matchDate").addEventListener("change", loadMatches);
}

if ($("league")) {
  $("league").addEventListener("change", loadMatches);
}

loadMatches();
