// ===========================================================
// Harmona's Christmas surprise: "Who's That Pokémon?"
// Unlocked by the Christmas gift code (when Harmona, W015, is discovered).
//
// PokéAPI fair use (https://pokeapi.co/docs/v2#fairuse):
//  - Only ONE API request per device: the species name list, which is
//    cached in memory (js/pokeapi.js) and on the device by the service worker.
//  - Artwork comes from the PokéAPI sprites repository on GitHub, one image at
//    a time (the next round's image is preloaded), and is cached too.
//  - PokéAPI is credited on screen.
// ===========================================================
import { db } from "../data.js";
import { store } from "../store.js";
import { CONFIG } from "../config.js";
import { artHTML } from "../art.js";
import { esc, ICONS } from "../ui.js";
import { back, navigate } from "../router.js";
import { play } from "../sound.js";
import { speciesList, artUrl } from "../pokeapi.js";

const ROUNDS = 10;
const CLASSIC_MAX = 151; // Kanto

export const gameUnlocked = () => store.isUnlocked(CONFIG.ending.pokemonId) || CONFIG.dev;

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const RANKS = [
  [10, "Pokémon Professor", "A perfect score! Harmona is singing your praises."],
  [8, "Champion", "Hardly a silhouette can fool you."],
  [6, "Gym Leader", "A seriously impressive Pokédex brain."],
  [4, "Ace Trainer", "Solid! A few more rounds and you'll be unstoppable."],
  [2, "Bug Catcher", "Every Champion started somewhere."],
  [0, "Magikarp Fan", "Splash! Try again, Magikarp evolves eventually."],
];
const rankFor = (score) => RANKS.find(([min]) => score >= min);

/** Builds one game: 10 answers (up to 2 of his favourites) with 3 wrong options each. */
function buildRounds(species, master) {
  const pool = master ? species : species.filter((s) => s.id <= CLASSIC_MAX);
  const byId = new Map(pool.map((s) => [s.id, s]));
  const favs = shuffle(store.state.favorites.national.filter((id) => byId.has(id))).slice(0, 2);
  const answers = favs.map((id) => byId.get(id));
  while (answers.length < ROUNDS) {
    const s = pick(pool);
    if (!answers.includes(s)) answers.push(s);
  }
  return shuffle(answers).map((answer) => {
    const options = [answer];
    while (options.length < 4) {
      const s = pick(pool);
      if (!options.includes(s)) options.push(s);
    }
    return { answer, options: shuffle(options), fav: favs.includes(answer.id), pool };
  });
}

function preload(id) { const img = new Image(); img.src = artUrl(id); }

export function renderGame(root) {
  if (!gameUnlocked()) return navigate("/home");
  const harmona = db.byId.get(CONFIG.ending.pokemonId);
  const page = document.createElement("section");
  page.className = "wtp";
  root.appendChild(page);

  let game = null; // { master, rounds, index, score, answered }

  const bar = (middle) => `<header class="wtp__bar">
      <button class="icon-btn" data-exit aria-label="Back">${ICONS.back}</button>
      ${middle}
      <span class="wtp__bar-gap"></span>
    </header>`;

  // ---------- Intro ----------
  function intro() {
    const { best, bestMaster } = store.state.game;
    page.innerHTML = `
      ${bar(`<p class="eyebrow">A gift from Harmona</p>`)}
      <div class="wtp__intro">
        <div class="wtp__harmona">${artHTML(harmona, { eager: true })}</div>
        <h1 class="wtp__title">Who's That<br>Pokémon?</h1>
        <p class="wtp__sub">Christmas Special</p>
        <p class="wtp__lead">${ROUNDS} silhouettes. Name as many as you can.${store.state.favorites.national.length ? " Keep an eye out for your favourites…" : ""}</p>
      </div>
      <div class="wtp__modes">
        <button class="card wtp__mode" data-mode="classic">
          <b>Classic</b><span>The original 151</span>
          <small>${best ? `Best: ${best}/${ROUNDS}` : "Not played yet"}</small>
        </button>
        <button class="card wtp__mode wtp__mode--master" data-mode="master">
          <b>Master</b><span>Every region</span>
          <small>${bestMaster ? `Best: ${bestMaster}/${ROUNDS}` : "Not played yet"}</small>
        </button>
      </div>
      <p class="wtp__credit">Pokémon names and artwork from PokéAPI</p>`;
  }

  // ---------- Start ----------
  async function start(master) {
    page.innerHTML = `${bar(`<p class="eyebrow">Getting ready…</p>`)}<div class="wtp__loading"><div class="boot__emblem"></div></div>`;
    let species;
    try {
      species = await speciesList();
    } catch {
      if (!page.isConnected) return;
      page.innerHTML = `${bar("")}<div class="card empty" style="margin-top:12vh"><div class="empty__icon">📡</div>
        <h2>No connection</h2><p>This game needs the internet the first time it's played.</p>
        <button class="btn btn--gold" style="margin-top:16px" data-mode="${master ? "master" : "classic"}">Try again</button></div>`;
      return;
    }
    if (!page.isConnected) return;
    game = { master, rounds: buildRounds(species, master), index: 0, score: 0, answered: false };
    round();
  }

  // ---------- A round ----------
  function round() {
    const r = game.rounds[game.index];
    game.answered = false;
    const dots = game.rounds.map((x, i) =>
      `<i class="${i < game.index ? (x.correct ? "is-right" : "is-wrong") : i === game.index ? "is-now" : ""}"></i>`).join("");

    page.innerHTML = `
      ${bar(`<p class="wtp__round">Round ${game.index + 1} of ${ROUNDS}</p>`)}
      <div class="wtp__dots" aria-hidden="true">${dots}</div>
      <div class="wtp__stage is-loading">
        <div class="wtp__rays" aria-hidden="true"></div>
        <img class="wtp__mon" src="${artUrl(r.answer.id)}" alt="A mystery Pokémon's silhouette" draggable="false">
      </div>
      <p class="wtp__q" aria-live="polite">Who's that Pokémon?</p>
      <div class="wtp__choices">
        ${r.options.map((o) => `<button class="wtp__choice" data-pick="${o.id}" disabled>${esc(o.name)}</button>`).join("")}
      </div>
      <button class="btn btn--gold btn--lg btn--block wtp__next" data-next hidden>${game.index === ROUNDS - 1 ? "See my score" : "Next"}</button>`;

    const img = page.querySelector(".wtp__mon");
    const ready = () => {
      page.querySelector(".wtp__stage").classList.remove("is-loading");
      page.querySelectorAll("[data-pick]").forEach((b) => (b.disabled = false));
      const next = game.rounds[game.index + 1];
      if (next) preload(next.answer.id);
    };
    img.addEventListener("load", ready, { once: true });
    img.addEventListener("error", () => {
      // Artwork missing (or offline): swap in a different Pokémon for this round.
      const used = new Set(game.rounds.map((x) => x.answer.id));
      const options = r.pool.filter((s) => !used.has(s.id));
      if (!options.length || !page.isConnected) return;
      const old = r.answer, swap = pick(options);
      r.answer = swap;
      r.fav = false;
      r.options = [swap, ...r.options.filter((o) => o !== old && o !== swap)];
      while (r.options.length < 4) { const s = pick(r.pool); if (!r.options.includes(s)) r.options.push(s); }
      r.options = shuffle(r.options);
      round();
    }, { once: true });
    if (img.complete && img.naturalWidth) ready();
  }

  function answer(id) {
    if (game.answered) return;
    game.answered = true;
    const r = game.rounds[game.index];
    r.correct = id === r.answer.id;
    if (r.correct) game.score += 1;

    page.querySelectorAll("[data-pick]").forEach((b) => {
      b.disabled = true;
      const bid = Number(b.dataset.pick);
      if (bid === r.answer.id) b.classList.add("is-right");
      else if (bid === id) b.classList.add("is-wrong");
    });
    page.querySelector(".wtp__stage").classList.add("is-revealed");
    page.querySelector(".wtp__mon").alt = r.answer.name;
    page.querySelector(".wtp__q").innerHTML = `It's <b>${esc(r.answer.name)}</b>!${r.fav ? `<span class="wtp__fav">${ICONS.star} One of your favourites</span>` : ""}`;
    const dot = page.querySelectorAll(".wtp__dots i")[game.index];
    dot.className = r.correct ? "is-right" : "is-wrong";
    play(r.correct ? "achievement" : "error");
    const next = page.querySelector("[data-next]");
    next.hidden = false;
    next.focus({ preventScroll: true });
  }

  // ---------- Results ----------
  function results() {
    const isBest = store.saveGameScore(game.score, game.master);
    const [, rank, note] = rankFor(game.score);
    const best = store.state.game[game.master ? "bestMaster" : "best"];
    const found = game.rounds.map((r) => `<a class="wtp__found${r.correct ? "" : " is-miss"}" href="#/dex/national/${r.answer.id}">
        <img src="${artUrl(r.answer.id)}" alt="" loading="lazy"><span>${esc(r.answer.name)}</span></a>`).join("");
    page.innerHTML = `
      ${bar(`<p class="eyebrow">${game.master ? "Master" : "Classic"} · Results</p>`)}
      <div class="wtp__result">
        <div class="wtp__harmona wtp__harmona--sm">${artHTML(harmona, { eager: true })}</div>
        <p class="wtp__scoreline"><b>${game.score}</b><span>/ ${ROUNDS}</span></p>
        <h1 class="wtp__rank">${rank}</h1>
        <p class="wtp__lead">${note}</p>
        <p class="wtp__best">${isBest && game.score ? "✨ New personal best!" : `Personal best: ${best}/${ROUNDS}`}</p>
      </div>
      <div class="wtp__found-grid">${found}</div>
      <div class="wtp__actions">
        <button class="btn btn--gold btn--lg btn--block" data-mode="${game.master ? "master" : "classic"}">Play again</button>
        <button class="btn btn--ghost btn--block" data-intro>Change mode</button>
      </div>
      <p class="wtp__credit">Pokémon names and artwork from PokéAPI</p>`;
    play("jingle");
  }

  page.addEventListener("click", (e) => {
    if (e.target.closest("[data-exit]")) return back("#/home");
    const mode = e.target.closest("[data-mode]");
    if (mode) return start(mode.dataset.mode === "master");
    if (e.target.closest("[data-intro]")) return intro();
    const choice = e.target.closest("[data-pick]");
    if (choice) return answer(Number(choice.dataset.pick));
    if (e.target.closest("[data-next]")) {
      game.index += 1;
      return game.index < ROUNDS ? round() : results();
    }
  });

  intro();
}
