
"use strict";

/* IDDIA ANALIZ PRO - Stabil Surum */
const API = "https://sportscore.com";
const $ = id => document.getElementById(id);

const matchesBox = $("matches");
const analysisBox = $("analysis");
const dateInput = $("matchDate");
const leagueInput = $("league");

let allMatches = [];
let teamCache = new Map();
let isLoading = false;
let requestQueue = Promise.resolve();

const TEAM_LIMIT = 20;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

function safe(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  })[c]);
}

function arrayFrom(data) {
  if (Array.isArray(data)) return data;
  return data?.matches || data?.fixtures || data?.events ||
    data?.data?.matches || data?.data?.fixtures ||
    data?.result?.matches || [];
}

async function api(path, params = {}) {
  const url = new URL(API + path);
  Object.entries(params).forEach(([k,v]) => url.searchParams.set(k,v));

  const response = await fetch(url, {
    cache: "no-store",
    headers: { Accept: "application/json" }
  });

  if (!response.ok) throw new Error("API hatası: " + response.status);
  return response.json();
}

function name(match, side) {
  const v = match[side] || match[side + "_team"] || match.teams?.[side];
  return typeof v === "object" ? v?.name || "Bilinmiyor" : v || "Bilinmiyor";
}

function slug(match, side) {
  const v = match[side] || match[side + "_team"] || match.teams?.[side];
  if (typeof v === "object" && v.slug) return v.slug;
  return match[side + "_slug"] || null;
}

function league(match) {
  const v = match.competition || match.league || match.tournament;
  return typeof v === "object" ? v.name || "Futbol" : v || "Futbol";
}

function matchDate(match) {
  const v = match.time || match.start_time || match.datetime ||
    match.date || match.starting_at;
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function matchTime(match) {
  const d = matchDate(match);
  return d ? d.toLocaleTimeString("tr-TR", {
    hour:"2-digit", minute:"2-digit", timeZone:"Europe/Istanbul"
  }) : "Saat bilinmiyor";
}

function status(match) {
  const raw = [
    match.status_text,
    typeof match.status === "object" ? match.status?.name : match.status,
    typeof match.status === "object" ? match.status?.short : "",
    match.state
  ].filter(Boolean).join(" ").toLowerCase();

  if (/finished|complete|ended|full time|\bft\b|\baet\b/.test(raw)) return "BİTTİ";
  if (/live|in.?progress|half time|\b1h\b|\b2h\b|\bht\b/.test(raw)) return "CANLI";
  if (/upcoming|scheduled|not.?started|\bns\b|timed/.test(raw)) return "BAŞLAMADI";

  const d = matchDate(match);
  if (d && d.getTime() > Date.now()) return "BAŞLAMADI";

  return "BİLİNMİYOR";
}

function scores(match) {
  return [
    match.home_score ?? match.score?.home ?? match.scores?.home_score,
    match.away_score ?? match.score?.away ?? match.scores?.away_score
  ];
}

function finished(match) {
  const [h,a] = scores(match);
  return status(match) === "BİTTİ" &&
    h !== null && h !== undefined && a !== null && a !== undefined &&
    Number.isFinite(Number(h)) && Number.isFinite(Number(a));
}

async function teamMatches(teamSlug) {
  if (!teamSlug) return [];
  if (teamCache.has(teamSlug)) return teamCache.get(teamSlug);

  const promise = api("/api/widget/team/", {
    sport:"football", slug:teamSlug, limit:String(TEAM_LIMIT)
  }).then(data => arrayFrom(data))
    .catch(err => {
      console.warn("Takım verisi alınamadı:", teamSlug, err);
      return [];
    });

  teamCache.set(teamSlug, promise);
  return promise;
}

function teamStats(matches, teamSlug, teamName) {
  const games = matches.filter(finished).filter(m =>
    slug(m,"home") === teamSlug ||
    slug(m,"away") === teamSlug ||
    name(m,"home").toLowerCase() === teamName.toLowerCase() ||
    name(m,"away").toLowerCase() === teamName.toLowerCase()
  ).slice(0, TEAM_LIMIT);

  let wins=0, draws=0, losses=0, scored=0, conceded=0;
  let homeGoals=0, homeAgainst=0, homeCount=0;
  let awayGoals=0, awayAgainst=0, awayCount=0;

  games.forEach(m => {
    const [h,a] = scores(m);
    const isHome =
      slug(m,"home") === teamSlug ||
      name(m,"home").toLowerCase() === teamName.toLowerCase();

    const gf = Number(isHome ? h : a);
    const ga = Number(isHome ? a : h);

    scored += gf;
    conceded += ga;

    if (gf > ga) wins++;
    else if (gf === ga) draws++;
    else losses++;

    if (isHome) {
      homeGoals += gf; homeAgainst += ga; homeCount++;
    } else {
      awayGoals += gf; awayAgainst += ga; awayCount++;
    }
  });

  return {
    count:games.length, wins, draws, losses,
    avgScored:games.length ? scored/games.length : 0,
    avgConceded:games.length ? conceded/games.length : 0,
    homeScored:homeCount ? homeGoals/homeCount : null,
    homeConceded:homeCount ? homeAgainst/homeCount : null,
    awayScored:awayCount ? awayGoals/awayCount : null,
    awayConceded:awayCount ? awayAgainst/awayCount : null
  };
}

function poisson(lambda, goals) {
  let p = Math.exp(-lambda);
  for (let i=1; i<=goals; i++) p *= lambda/i;
  return p;
}

function predict(home, away) {
  if (!home.count || !away.count) return null;

  const hx = Math.max(.2, Math.min(4.5,
    ((home.homeScored ?? home.avgScored) +
     (away.awayConceded ?? away.avgConceded))/2 * 1.08));

  const ax = Math.max(.2, Math.min(4.5,
    ((away.awayScored ?? away.avgScored) +
     (home.homeConceded ?? home.avgConceded))/2 * .92));

  let one=0, draw=0, two=0, over=0, under=0, btts=0;

  for (let h=0; h<=9; h++) {
    for (let a=0; a<=9; a++) {
      const p = poisson(hx,h)*poisson(ax,a);
      if (h>a) one+=p;
      else if (h===a) draw+=p;
      else two+=p;
      if (h+a>=3) over+=p;
      else under+=p;
      if (h>0 && a>0) btts+=p;
    }
  }

  const total=one+draw+two;
  one/=total; draw/=total; two/=total;
  over/=total; under/=total; btts/=total;

  const markets = [
    ["MS 1",one],["MS X",draw],["MS 2",two],
    ["2.5 ÜST",over],["2.5 ALT",under],
    ["KG VAR",btts],["KG YOK",1-btts]
  ].sort((a,b)=>b[1]-a[1]);

  return {hx,ax,one,draw,two,over,under,btts,markets,
    sample:Math.min(home.count,away.count)};
}

function pct(v) {
  return (v*100).toFixed(1)+"%";
}

function predictionHTML(p) {
  if (!p) return `
    <div class="prediction-panel">
      <b>Yeterli geçmiş maç verisi bulunamadı.</b>
      <p>Bu karşılaşma için güvenilir tahmin üretilemedi.</p>
    </div>`;

  return `
    <div class="prediction-panel">
      <b>⚡ Otomatik Tahmin</b>
      <div class="prediction-grid">
        <p>MS 1: <b>${pct(p.one)}</b></p>
        <p>MS X: <b>${pct(p.draw)}</b></p>
        <p>MS 2: <b>${pct(p.two)}</b></p>
        <p>2.5 ÜST: <b>${pct(p.over)}</b></p>
        <p>2.5 ALT: <b>${pct(p.under)}</b></p>
        <p>KG VAR: <b>${pct(p.btts)}</b></p>
      </div>
      <p><b>Modelin en yüksek olasılığı:</b> ${safe(p.markets[0][0])}</p>
      <p>Olasılık: ${pct(p.markets[0][1])}</p>
      <small>Hesaplamada kullanılan en düşük takım maç sayısı: ${p.sample}</small>
    </div>`;
}

async function analyzeMatch(match) {
  analysisBox.innerHTML = "<p>Takım verileri inceleniyor...</p>";

  const homeName=name(match,"home");
  const awayName=name(match,"away");
  const homeSlug=slug(match,"home");
  const awaySlug=slug(match,"away");

  const [hm,am] = await Promise.all([
    teamMatches(homeSlug), teamMatches(awaySlug)
  ]);

  const hs=teamStats(hm,homeSlug,homeName);
  const as=teamStats(am,awaySlug,awayName);
  const p=predict(hs,as);

  let h2hHTML="İkili rekabet verisi alınmadı.";

  if (homeSlug && awaySlug) {
    try {
      const data=await api("/api/v1/h2h/", {
        sport:"football", team1:homeSlug, team2:awaySlug, limit:"10"
      });
      const h2h=arrayFrom(data);
      if (h2h.length) {
        h2hHTML=h2h.slice(0,10).map(m=>{
          const [h,a]=scores(m);
          return `<p>${safe(name(m,"home"))} ${safe(h)} - ${safe(a)} ${safe(name(m,"away"))}</p>`;
        }).join("");
      }
    } catch(e) { console.warn("H2H alınamadı",e); }
  }

  const form=(n,s)=>`
    <div class="analysis-card">
      <b>${safe(n)}</b>
      <p>İncelenen maç: ${s.count}</p>
      <p>Galibiyet: ${s.wins} | Beraberlik: ${s.draws} | Mağlubiyet: ${s.losses}</p>
      <p>Maç başına atılan gol: ${s.avgScored.toFixed(2)}</p>
      <p>Maç başına yenilen gol: ${s.avgConceded.toFixed(2)}</p>
    </div>`;

  analysisBox.innerHTML=`
    <div class="analysis-card">
      <h3>${safe(homeName)} - ${safe(awayName)}</h3>
      <p>${safe(league(match))} | ${safe(matchTime(match))}</p>
      <hr>
      <h3>📊 Son maç performansı</h3>
      ${form(homeName,hs)}
      ${form(awayName,as)}
      <hr>
      <h3>⚽ Tahmin motoru</h3>
      ${predictionHTML(p)}
      ${p ? `
        <p>Gol beklentisi: ${safe(homeName)} ${p.hx.toFixed(2)} - ${p.ax.toFixed(2)} ${safe(awayName)}</p>
        <h4>Olasılık sıralaması</h4>
        ${p.markets.map(m=>`<p>${safe(m[0])}: <b>${pct(m[1])}</b> | Teorik oran: ${(1/m[1]).toFixed(2)}</p>`).join("")}
      ` : ""}
      <hr>
      <h3>🤝 İkili rekabet</h3>
      ${h2hHTML}
      <hr>
      <h3>📋 Kadro ve sakatlık bilgisi</h3>
      <p>Bu maç için doğrulanmış ilk 11 ve sakatlık verisi alınamadı. Bu nedenle oyuncu bilgisi tahmin olarak sunulmuyor.</p>
      <p><small>Bu model geçmiş takım skorlarını kullanır. Kesin sonuç veya kazanç garantisi değildir.</small></p>
    </div>`;
  analysisBox.scrollIntoView({behavior:"smooth",block:"start"});
}

function leagueMatches(matches) {
  const selected=leagueInput?.value || "all";
  const names={
    "eng.1":["premier league"],
    "esp.1":["la liga"],
    "ger.1":["bundesliga"],
    "ita.1":["serie a"],
    "tur.1":["süper lig","super lig"],
    "uefa.champions":["champions league"]
  };
  if (selected==="all" || !names[selected]) return matches;
  return matches.filter(m=>names[selected].some(x=>league(m).toLowerCase().includes(x)));
}

async function renderMatches() {
  const matches=leagueMatches(allMatches).sort((a,b)=>
    (matchDate(a)?.getTime()||0)-(matchDate(b)?.getTime()||0));

  if (!matches.length) {
    matchesBox.innerHTML='<p class="empty">Bu tarihte başlamamış maç bulunamadı.</p>';
    return;
  }

  matchesBox.innerHTML=matches.map((m,i)=>`
    <div class="match">
      <div class="competition">${safe(league(m))}</div>
      <div class="teams">
        <span>${safe(name(m,"home"))}</span>
        <strong class="score">VS</strong>
        <span>${safe(name(m,"away"))}</span>
      </div>
      <div class="match-info">
        <span>🟢 BAŞLAMADI</span>
        <span>${safe(matchTime(m))}</span>
      </div>
      <div id="quick-${i}" class="quick-prediction">Tahmin hazırlanıyor...</div>
      <button type="button" class="analysis-button" data-index="${i}">Detaylı maç analizi</button>
    </div>`).join("");

  matchesBox.querySelectorAll(".analysis-button").forEach(btn=>{
    btn.addEventListener("click",()=>analyzeMatch(matches[Number(btn.dataset.index)]));
  });

  // Aynı anda en fazla 4 maç analiz edilir.
  let index=0;
  async function worker() {
    while(index<matches.length) {
      const i=index++;
      const el=$("quick-"+i);
      try {
        const m=matches[i];
        const [hm,am]=await Promise.all([
          teamMatches(slug(m,"home")),teamMatches(slug(m,"away"))
        ]);
        const p=predict(
          teamStats(hm,slug(m,"home"),name(m,"home")),
          teamStats(am,slug(m,"away"),name(m,"away"))
        );
        if(el) el.innerHTML=predictionHTML(p);
      } catch(e) {
        if(el) el.textContent="Tahmin verisi alınamadı.";
      }
    }
  }
  await Promise.all(Array.from({length:4},worker));
}

async function loadMatches() {
  if(isLoading) return;
  isLoading=true;
  matchesBox.innerHTML='<p class="empty">Maçlar yükleniyor...</p>';

  try {
    const date=dateInput?.value || today();
    const data=await api("/api/v1/fixtures/",{
      sport:"football",date,status:"upcoming",limit:"100"
    });

    const matches=arrayFrom(data);
    allMatches=matches.filter(m=>status(m)==="BAŞLAMADI");

    teamCache.clear();
    await renderMatches();

  } catch(e) {
    console.error(e);
    matchesBox.innerHTML=`
      <div class="empty">
        <p>Maç verileri alınamadı.</p>
        <p>${safe(e.message)}</p>
        <button id="retryButton">Tekrar dene</button>
      </div>`;
    $("retryButton")?.addEventListener("click",loadMatches);
  } finally {
    isLoading=false;
  }
}

window.loadMatches=loadMatches;

if(dateInput) {
  dateInput.value=dateInput.value || today();
  dateInput.addEventListener("change",loadMatches);
}
leagueInput?.addEventListener("change",renderMatches);

loadMatches();
console.log("İddia Analiz Pro hazır.");
