
const leagues = [
  "eng.1",
  "esp.1",
  "ger.1",
  "ita.1",
  "fra.1",
  "tur.1",
  "uefa.champions",
  "uefa.europa"
];

let matches = [];

const matchArea = document.getElementById("matches");
const analysisArea = document.getElementById("analysis");

const dateInput = document.getElementById("matchDate");
const leagueInput = document.getElementById("league");

dateInput.value = new Date().toLocaleDateString("en-CA");

async function loadMatches() {

  matchArea.innerHTML =
    '<div class="empty">Maçlar yükleniyor...</div>';

  try {

    const selectedLeague = leagueInput.value;

    const selectedDate =
      dateInput.value.replaceAll("-", "");

    const selectedLeagues =
      selectedLeague === "all"
        ? leagues
        : [selectedLeague];

    const results = await Promise.all(
      selectedLeagues.map(async league => {

        const url =
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard?dates=${selectedDate}`;

        const response = await fetch(url);

        if (!response.ok) {
          throw new Error("Veri alınamadı");
        }

        return await response.json();

      })
    );

    matches = [];

    results.forEach(data => {

      (data.events || []).forEach(event => {

        const competition =
          event.competitions[0];

        const home =
          competition.competitors.find(
            team => team.homeAway === "home"
          );

        const away =
          competition.competitors.find(
            team => team.homeAway === "away"
          );

        if (!home || !away) return;

        matches.push({

          id: event.id,

          league:
            data.leagues?.[0]?.name || "Futbol",

          home: home.team.displayName,

          away: away.team.displayName,

          homeScore: home.score ?? "-",

          awayScore: away.score ?? "-",

          status:
            event.status.type.description,

          state:
            event.status.type.state,

          time: event.date

        });

      });

    });

    matches.sort(
      (a, b) =>
        new Date(a.time) - new Date(b.time)
    );

    displayMatches();

  } catch (error) {

    matchArea.innerHTML =
      '<div class="empty">Maç verileri alınamadı. İnternet bağlantını kontrol et ve tekrar dene.</div>';

    console.error(error);

  }

}

function displayMatches() {

  if (matches.length === 0) {

    matchArea.innerHTML =
      '<div class="empty">Seçilen tarihte maç bulunamadı.</div>';

    return;

  }

  matchArea.innerHTML = "";

  matches.forEach(match => {

    const live = match.state === "in";

    const score =
      match.state === "pre"
        ? "VS"
        : `${match.homeScore} - ${match.awayScore}`;

    const card = document.createElement("div");

    card.className = "match";

    card.innerHTML = `
      <p style="color:#39d98a;font-size:11px">
        ${match.league}
      </p>

      <div class="teams">
        <span>${match.home}</span>

        <span class="score">${score}</span>

        <span>${match.away}</span>
      </div>

      <p style="color:#93a4bc;font-size:11px">
        ${live ? "● CANLI" : match.status}
        •
        ${new Date(match.time).toLocaleTimeString(
          "tr-TR",
          {hour:"2-digit",minute:"2-digit"}
        )}
      </p>
    `;

    card.addEventListener("click", () => {
      showAnalysis(match);
    });

    matchArea.appendChild(card);

  });

}

function showAnalysis(match) {

  analysisArea.innerHTML = `

    <h3>
      ${match.home} - ${match.away}
    </h3>

    <h2 style="color:#39d98a">
      ${match.homeScore} - ${match.awayScore}
    </h2>

    <p>
      Lig: ${match.league}
    </p>

    <p>
      Durum: ${match.status}
    </p>

    <p>
      Maç tarihi:
      ${new Date(match.time).toLocaleString("tr-TR")}
    </p>

    <p style="color:#93a4bc;font-size:12px">
      Bu sürüm canlı fikstür ve skor analizi sunar.
      Ayrıntılı son 20 maç, sakatlık ve bahis oranları
      için ek veri kaynakları gereklidir.
    </p>

  `;

}

leagueInput.addEventListener(
  "change",
  loadMatches
);

dateInput.addEventListener(
  "change",
  loadMatches
);

loadMatches();

setInterval(loadMatches, 60000);
