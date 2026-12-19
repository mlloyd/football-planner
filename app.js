const COOKIE_NAME = "football_match_state";
const PLAYER_MAPPING_KEY = "football_matchday_player_mapping";
const PLAYER_IDS = Array.from({ length: 8 }, (_, index) => `player${index + 1}`);
const SCORE_IDS = ["home", "away"];
let shouldSaveParsedMatch = false;
let playerMapping = {};
let activeMatchday = null;
let scheduleLoadId = 0;

function getRotationRoot() {
  const projectName = location.pathname.split("/").filter(Boolean)[0];
  if (location.hostname.endsWith(".github.io") && projectName) {
    const owner = location.hostname.slice(0, -".github.io".length);
    return `https://raw.githubusercontent.com/${owner}/${projectName}/main/rotations/matchdays`;
  }
  return new URL("rotations/matchdays/", document.baseURI).href.replace(/\/$/, "");
}

const ROTATION_ROOT = getRotationRoot();

function newMatch() {
  return {
    teams: {
      home: { name: "Team", score: 0 },
      away: { name: "Opposition", score: 0 }
    },
    selectedMatchday: null,
    squadSize: 8
  };
}

function getCookie(name) {
  const prefix = `${name}=`;
  const entry = document.cookie.split(";").map(cookie => cookie.trim()).find(cookie => cookie.startsWith(prefix));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice(prefix.length));
  } catch {
    return null;
  }
}

function parseSavedMatch(value) {
  if (!value) return null;
  try {
    const saved = JSON.parse(value);
    if (!saved || typeof saved !== "object" || !saved.teams) return null;
    const homeTeam = saved.teams.home;
    if (!homeTeam || typeof homeTeam !== "object") return null;
    saved.teams.home = {
      name: typeof homeTeam.name === "string" &&
        !["Home Team", "Team"].includes(homeTeam.name)
        ? homeTeam.name.slice(0, 32)
        : "Team",
      score: clampScore(homeTeam.score)
    };
    const awayTeam = saved.teams.away || {};
    saved.teams.away = {
      name: typeof awayTeam.name === "string" && awayTeam.name !== "Away Team"
        ? awayTeam.name.slice(0, 32)
        : "Opposition",
      score: clampScore(awayTeam.score)
    };
    saved.selectedMatchday = Number.isInteger(saved.selectedMatchday) &&
      saved.selectedMatchday >= 1 && saved.selectedMatchday <= 12
      ? saved.selectedMatchday
      : null;
    saved.squadSize = [6, 7, 8].includes(saved.squadSize) ? saved.squadSize : 8;
    delete saved.selectedDate;
    delete saved.rotations;
    delete saved.quarterMinutes;
    shouldSaveParsedMatch = JSON.stringify(saved) !== value;
    return saved;
  } catch {
    return null;
  }
}

function clampScore(value) {
  const score = Number.parseInt(value, 10);
  return Number.isFinite(score) ? Math.min(999, Math.max(0, score)) : 0;
}

function loadPlayerMapping() {
  try {
    const stored = localStorage.getItem(PLAYER_MAPPING_KEY);
    if (!stored) return {};
    const saved = JSON.parse(stored);
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      throw new Error("The saved mapping is not an object.");
    }
    return Object.fromEntries(PLAYER_IDS
      .map(playerId => [playerId, typeof saved[playerId] === "string" ? saved[playerId].trim().slice(0, 32) : ""])
      .filter(([, name]) => name));
  } catch (error) {
    console.error("Could not load the local player mapping.", error);
    document.getElementById("player-mapping-status").textContent =
      "Could not load the saved mapping from this browser.";
    return {};
  }
}

let state = parseSavedMatch(getCookie(COOKIE_NAME)) || newMatch();
playerMapping = loadPlayerMapping();
let saveTimer;

function saveMatch() {
  const serialized = JSON.stringify(state);
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(serialized)}; Max-Age=31536000; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  const status = document.getElementById("save-status");
  clearTimeout(saveTimer);
  if (getCookie(COOKIE_NAME) === serialized) {
    status.textContent = "Saved in this browser";
    status.classList.remove("error");
    saveTimer = setTimeout(() => {
      status.textContent = "Saved in this browser";
    }, 2200);
  } else {
    status.textContent = "Could not save — cookies may be disabled";
    status.classList.add("error");
  }
}

function getInitials(name, fallback) {
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join("");
  return initials.toUpperCase() || fallback;
}

function updateTeamHeader(teamId) {
  const team = state.teams[teamId];
  const badge = document.querySelector(`[data-badge="${teamId}"]`);
  if (badge) badge.textContent = getInitials(team.name, teamId[0].toUpperCase());
}

function displayPlayer(playerId) {
  return playerMapping[playerId] || playerId.replace(/^player(\d+)$/, "Player $1");
}

function renderPlayerMappingFields() {
  const fields = document.getElementById("player-mapping-fields");
  fields.replaceChildren();
  PLAYER_IDS.forEach(playerId => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const number = playerId.slice("player".length);
    label.htmlFor = `mapping-${playerId}`;
    label.textContent = `Player ${number}`;
    input.id = `mapping-${playerId}`;
    input.type = "text";
    input.maxLength = 32;
    input.autocomplete = "off";
    input.dataset.playerMapping = playerId;
    input.value = playerMapping[playerId] || "";
    label.append(input);
    fields.append(label);
  });
}

function renderMatchdaySchedule(manifest, matchdays) {
  const matchdaySelect = document.getElementById("matchday-select");
  matchdaySelect.replaceChildren();
  matchdays.forEach(matchday => {
    const option = document.createElement("option");
    option.value = matchday.matchday;
    option.textContent = `Matchday ${matchday.matchday}`;
    matchdaySelect.append(option);
  });

  const selectedMatchday = matchdays.find(item => item.matchday === state.selectedMatchday) || matchdays[0];
  matchdaySelect.value = String(selectedMatchday.matchday);
  matchdaySelect.disabled = false;
  if (state.selectedMatchday !== selectedMatchday.matchday) {
    state.selectedMatchday = selectedMatchday.matchday;
    saveMatch();
  }
  renderSelectedMatchday(selectedMatchday);

  matchdaySelect.onchange = () => {
    const matchday = matchdays.find(item => item.matchday === Number(matchdaySelect.value));
    if (!matchday) return;
    state.selectedMatchday = matchday.matchday;
    renderSelectedMatchday(matchday);
    saveMatch();
  };
  document.getElementById("matchday-status").textContent =
    `${manifest.matchdays.length} reusable matchday rotations available.`;
}

function renderSelectedMatchday(matchday) {
  activeMatchday = matchday;
  const container = document.getElementById("selected-matchday");
  container.replaceChildren();
  const heading = document.createElement("h3");
  heading.className = "matchday-heading";
  heading.textContent = `Matchday ${matchday.matchday}`;
  const quarterGrid = document.createElement("div");
  quarterGrid.className = "season-quarter-grid";
  matchday.quarters.forEach(quarter => {
    const quarterCard = document.createElement("section");
    quarterCard.className = "season-quarter";
    const quarterHeading = document.createElement("h4");
    quarterHeading.textContent = `Q${quarter.number} · ${matchday.quarterMinutes} min`;
    const lineup = document.createElement("ul");
    lineup.className = "season-lineup";
    quarter.lineup.forEach(assignment => {
      const row = document.createElement("li");
      const position = document.createElement("span");
      position.className = "season-position";
      position.textContent = assignment.position;
      const player = document.createElement("strong");
      player.textContent = displayPlayer(assignment.player);
      row.append(position, player);
      lineup.append(row);
    });
    const substitutes = document.createElement("p");
    substitutes.className = "season-subs";
    substitutes.textContent = `Subs: ${quarter.substitutes.map(displayPlayer).join(", ")}`;
    quarterCard.append(quarterHeading, lineup, substitutes);
    quarterGrid.append(quarterCard);
  });
  const fileLink = document.createElement("a");
  fileLink.className = "season-file-link";
  fileLink.href = `${matchday.root}/${encodeURIComponent(matchday.file)}`;
  fileLink.textContent = "Open this matchday's rotation file";
  container.append(heading, quarterGrid, fileLink);
}

async function loadMatchdaySchedule() {
  const status = document.getElementById("matchday-status");
  const loadId = ++scheduleLoadId;
  const root = state.squadSize === 8 ? ROTATION_ROOT : `${ROTATION_ROOT}/squad-${state.squadSize}`;
  document.getElementById("matchday-select").disabled = true;
  document.getElementById("selected-matchday").replaceChildren();
  activeMatchday = null;
  status.textContent = "Loading matchday rotations…";
  try {
    const response = await fetch(`${root}/index.json`);
    if (!response.ok) throw new Error(`Schedule index request failed (${response.status}).`);
    const manifest = await response.json();
    if (!Array.isArray(manifest.matchdays) || manifest.matchdays.length !== 12) {
      throw new Error("The schedule index must list 12 matchdays.");
    }
    const matchdays = await Promise.all(manifest.matchdays.map(async entry => {
      const matchdayResponse = await fetch(`${root}/${encodeURIComponent(entry.file)}`);
      if (!matchdayResponse.ok) throw new Error(`Rotation file request failed for ${entry.file}.`);
      const matchday = await matchdayResponse.json();
      if (matchday.matchday !== entry.matchday || !Array.isArray(matchday.quarters) || matchday.quarters.length !== 4) {
        throw new Error(`Rotation file does not match the schedule index for matchday ${entry.matchday}.`);
      }
      return { ...matchday, file: entry.file, root };
    }));
    if (loadId !== scheduleLoadId) return;
    renderMatchdaySchedule(manifest, matchdays);
  } catch (error) {
    if (loadId !== scheduleLoadId) return;
    status.textContent = "The matchday rotation files could not be loaded.";
    console.error("Could not load the reusable matchday rotations.", error);
  }
}

function updateScore(teamId, value) {
  state.teams[teamId].score = clampScore(value);
  document.querySelector(`[data-score-input="${teamId}"]`).value = state.teams[teamId].score;
  saveMatch();
}

function render() {
  document.querySelector('[data-team-name="home"]').value = state.teams.home.name;
  updateTeamHeader("home");
  const awayName = document.querySelector('[data-score-team-name="away"]');
  awayName.value = state.teams.away.name;
  updateTeamHeader("away");
  SCORE_IDS.forEach(teamId => {
    document.querySelector(`[data-score-input="${teamId}"]`).value = state.teams[teamId].score;
  });
}

const homeNameInput = document.querySelector('[data-team-name="home"]');
homeNameInput.addEventListener("input", () => {
  state.teams.home.name = homeNameInput.value.slice(0, 32);
  updateTeamHeader("home");
  saveMatch();
});

const awayNameInput = document.querySelector('[data-score-team-name="away"]');
awayNameInput.addEventListener("input", () => {
  state.teams.away.name = awayNameInput.value.slice(0, 32);
  updateTeamHeader("away");
  saveMatch();
});

SCORE_IDS.forEach(teamId => {
  document.querySelector(`[data-score-input="${teamId}"]`).addEventListener("change", event => {
    updateScore(teamId, event.currentTarget.value);
  });
  document.querySelectorAll(`[data-team="${teamId}"][data-score-delta]`).forEach(button => {
    button.addEventListener("click", () => {
      updateScore(teamId, state.teams[teamId].score + Number(button.dataset.scoreDelta));
    });
  });
});

document.getElementById("new-match").addEventListener("click", () => {
  if (!window.confirm("Start a new match? This resets the score and team names.")) return;
  const selectedMatchday = state.selectedMatchday;
  const squadSize = state.squadSize;
  state = newMatch();
  state.selectedMatchday = selectedMatchday;
  state.squadSize = squadSize;
  render();
  saveMatch();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

const squadSizeSelect = document.getElementById("squad-size");
squadSizeSelect.value = String(state.squadSize);
squadSizeSelect.addEventListener("change", () => {
  state.squadSize = Number(squadSizeSelect.value);
  saveMatch();
  loadMatchdaySchedule();
});

const playerMappingForm = document.getElementById("player-mapping-form");
playerMappingForm.addEventListener("submit", event => {
  event.preventDefault();
  const updatedMapping = {};
  PLAYER_IDS.forEach(playerId => {
    const value = document.querySelector(`[data-player-mapping="${playerId}"]`).value.trim().slice(0, 32);
    if (value) updatedMapping[playerId] = value;
  });

  playerMapping = updatedMapping;
  try {
    localStorage.setItem(PLAYER_MAPPING_KEY, JSON.stringify(playerMapping));
    document.getElementById("player-mapping-status").textContent =
      "Mapping saved only in this browser.";
  } catch (error) {
    console.error("Could not save the player mapping in this browser.", error);
    document.getElementById("player-mapping-status").textContent =
      "Mapping applies for this visit but could not be saved in this browser.";
  }
  renderPlayerMappingFields();
  if (activeMatchday) renderSelectedMatchday(activeMatchday);
});

document.getElementById("clear-player-mapping").addEventListener("click", () => {
  playerMapping = {};
  try {
    localStorage.removeItem(PLAYER_MAPPING_KEY);
    document.getElementById("player-mapping-status").textContent =
      "Local player mapping cleared.";
  } catch (error) {
    console.error("Could not clear the local player mapping.", error);
    document.getElementById("player-mapping-status").textContent =
      "Mapping cleared for this visit but could not be removed from browser storage.";
  }
  renderPlayerMappingFields();
  if (activeMatchday) renderSelectedMatchday(activeMatchday);
});

render();
renderPlayerMappingFields();
if (shouldSaveParsedMatch) saveMatch();
loadMatchdaySchedule();
