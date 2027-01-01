// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/* global document, fetch, history, location, sessionStorage, setTimeout */

const EVERY_MS = 4000;
const AGENTS = { claude: "Claude Code", antigravity: "Antigravity" };
const byId = (id) => document.getElementById(id);

/** Makes an element. Texts come from GitHub and from agents, so they never become HTML. */
function make(tag, text = "", ...children) {
  const element = document.createElement(tag);
  element.textContent = text;
  element.append(...children);
  return element;
}

/** A link to GitHub, or only the text for every other address. */
function link(text, url) {
  if (!/^https:\/\/github\.com\//.test(url ?? "")) {
    return make("span", text);
  }
  const element = make("a", text);
  element.href = url;
  element.target = "_blank";
  element.rel = "noreferrer";
  return element;
}

const showTime = (at) =>
  new Date(at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** One line with a smaller one below it. */
const item = (main, more) => make("li", "", main, ...(more ? [make("small", more)] : []));

let key = sessionStorage.getItem("key");

/** Asks brk. The key goes into a header, which no other website can send. */
async function ask(path, method = "GET", secret = key) {
  const response = await fetch(path, { method, headers: { "x-brk-key": secret ?? "" } });
  const answer = await response.json();
  if (!response.ok) {
    throw new Error(answer.error);
  }
  return answer;
}

function showNow({ status }) {
  const { running, now, pausedSince, atLogin } = status;
  const isWorking = running && now?.card;
  const state = !running ? "off" : isWorking ? "works" : "waits";
  byId("state").dataset.state = state;
  byId("state").textContent = { off: "Not running", works: "Working", waits: "Waiting" }[state];
  byId("now-title").textContent = running
    ? now.text
    : `Start it with: ${atLogin ? "brk service on" : "brk run"}`;
  byId("now-detail").textContent = [
    running ? `Since ${showTime(now.since)}.` : "",
    pausedSince ? `Paused since ${showTime(pausedSince)}. The current card finishes.` : "",
    atLogin ? "Starts at every login." : "Does not start at the login.",
  ]
    .filter(Boolean)
    .join(" ");
  const toggle = byId("toggle");
  toggle.hidden = false;
  toggle.textContent = pausedSince ? "Resume" : "Pause";
  toggle.dataset.action = pausedSince ? "resume" : "pause";
}

function showWaits({ status }) {
  const { notes, reasons, pulls, reviews, unfinished } = status;
  const lines = [
    ...notes.map((text) => item(make("span", text))),
    ...reasons.map((text) => item(make("span", text))),
    ...pulls.map(({ pull, url, needsPerson }) =>
      item(
        link(pull, url),
        needsPerson ? "This pull request needs a person." : "Open. Repairs start by themselves.",
      ),
    ),
    ...reviews
      .filter(({ file }) => file)
      .map(({ repo, number, url, file }) =>
        item(link(`${repo}#${number}`, url), `A draft of your review is in ${file}`),
      ),
    ...unfinished.map(({ card, path }) => item(make("span", card), `Not finished, in ${path}`)),
  ];
  byId("waits").replaceChildren(...(lines.length ? lines : [item(make("span", "Nothing."))]));
}

function showAgents({ status, limits, hours }) {
  const lines = status.agents.map(({ agent, runsToday, runsPerDay, pause, signInEnds }) => {
    const bar = make("progress");
    bar.max = runsPerDay;
    bar.value = runsToday;
    bar.setAttribute("aria-label", `Runs of ${AGENTS[agent]} today`);
    const until = pause?.until ? ` until ${showTime(pause.until)}` : "";
    return make(
      "li",
      "",
      make("strong", AGENTS[agent]),
      make("small", `${runsToday} of ${runsPerDay} runs today`),
      bar,
      ...(pause ? [make("small", `Waits${until}: ${pause.text}`)] : []),
      ...(signInEnds ? [make("small", `The sign-in ends ${showTime(signInEnds)}`)] : []),
    );
  });
  byId("agents").replaceChildren(...lines);
  byId("limits").textContent = limits
    ? `Each run: at most ${limits.minutesPerRun} minutes and ${limits.turnsPerRun} turns. ${hours ? `Only during ${hours}.` : "At any time of the day."}`
    : "Nobody has said yet what agents may use here. Run: brk device setup";
}

function showRepos({ watched }) {
  const lines = watched.map(({ repo, folder, account, isThere }) =>
    item(
      link(repo, `https://github.com/${repo}`),
      `${folder}${isThere ? "" : " (gone)"}${account ? `, as @${account}` : ""}`,
    ),
  );
  byId("repos").replaceChildren(
    ...(lines.length ? lines : [item(make("span", "None. Add one with: brk watch add"))]),
  );
}

function showLog({ runs }) {
  const cell = (label, child, outcome) => {
    const td = make("td", "", child);
    td.dataset.label = label;
    if (outcome) {
      td.dataset.outcome = outcome;
    }
    return td;
  };
  const rows = runs.map(({ card, agent, startedAt, endedAt, outcome, detail, url }) => {
    const end = endedAt ? new Date(endedAt) : new Date();
    const minutes = String(Math.round((end - new Date(startedAt)) / 60_000));
    const result = url ? link(`${outcome}: ${detail}`, url) : make("span", `${outcome}: ${detail}`);
    return make(
      "tr",
      "",
      cell("Started", make("span", showTime(startedAt))),
      cell("Work", make("span", card ?? "")),
      cell("Agent", make("span", AGENTS[agent])),
      cell("Minutes", make("span", minutes)),
      cell("Result", result, outcome),
    );
  });
  byId("log").hidden = rows.length === 0;
  byId("log-empty").hidden = rows.length > 0;
  byId("log").tBodies[0].replaceChildren(...rows);
}

let shown = "";

/** Asks for the state and shows it. Within a minute without a change, the page stays as it is. */
async function refresh() {
  const message = byId("message");
  try {
    const state = await ask("/api/state");
    // The minutes of a run that works grow without any other change.
    const text = `${Math.floor(Date.now() / 60_000)} ${JSON.stringify(state)}`;
    if (text !== shown) {
      shown = text;
      for (const show of [showNow, showWaits, showAgents, showRepos, showLog]) {
        show(state);
      }
    }
    byId("main").hidden = false;
    message.hidden = true;
  } catch (error) {
    message.textContent =
      error instanceof TypeError
        ? "brk ui has ended, so this page is not up to date. The agents go on. Start it again with: brk ui"
        : error.message;
    message.hidden = false;
    byId("toggle").hidden = true;
  }
}

byId("toggle").addEventListener("click", async ({ currentTarget: button }) => {
  button.disabled = true;
  try {
    await ask(`/api/${button.dataset.action}`, "POST");
  } catch {
    // The next refresh says what is wrong.
  }
  await refresh();
  button.disabled = false;
});

// The address holds the key only until here, so it stays out of the history and of screenshots.
const [kind, secret] = location.hash.slice(1).split("=");
history.replaceState(null, "", "/");
if (kind === "key" && secret) {
  key = secret;
} else if (kind === "ticket" && secret) {
  key = await ask("/api/enter", "POST", secret).then(
    (answer) => answer.key,
    () => key,
  );
}
sessionStorage.setItem("key", key ?? "");

for (;;) {
  await refresh();
  await new Promise((resolve) => {
    setTimeout(resolve, EVERY_MS);
  });
}
