// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/* global document, history, location, setTimeout, window */

import { loadCommands, openCommand, showJobs, startCommands } from "/commands.js";
import { ask, byId, item, link, make, setKey, showTime } from "/shared.js";
import { loadDevice, loadRepo, startWork } from "/work.js";

const EVERY_MS = 4000;
const AGENTS = { claude: "Claude Code", antigravity: "Antigravity", grok: "Grok Build" };
const VIEWS = [...document.querySelectorAll(".view")].map(({ id }) => id.replace("-view", ""));
/** What a part asks for when somebody opens it. */
const LOADS = { work: loadRepo, device: loadDevice };
let view = "";

/** Shows one part of the page, the one in the address. */
function showView() {
  const wanted = location.hash.slice(1);
  const shown = VIEWS.includes(wanted) ? wanted : VIEWS[0];
  for (const id of VIEWS) {
    byId(`${id}-view`).hidden = id !== shown;
  }
  for (const entry of byId("views").children) {
    const isShown = entry.getAttribute("href") === `#${shown}`;
    entry.setAttribute("aria-current", isShown ? "page" : "false");
  }
  if (view !== shown) {
    view = shown;
    void LOADS[view]?.();
  }
}

/** Keeps the chosen folder when the list changes. */
function showFolders({ folders, watched }) {
  const select = byId("folder");
  const before = select.value;
  const options = folders.map((folder) => {
    const repo = watched.find((entry) => entry.folder === folder)?.repo;
    const name = folder.split(/[\\/]/).at(-1);
    const option = make("option", `${repo ?? name} (${folder})`);
    option.value = folder;
    return option;
  });
  select.replaceChildren(...options);
  if (folders.includes(before)) {
    select.value = before;
  }
  if (select.value !== before) {
    void loadCommands();
    void LOADS[view]?.();
  }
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
  const login = byId("login");
  login.textContent = atLogin
    ? "Stop, and do not start at the login"
    : "Start now and at every login";
  login.dataset.command = atLogin ? "service off" : "service on";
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
  byId("agent-list").replaceChildren(...lines);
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
      for (const show of [
        showFolders,
        showJobs,
        showNow,
        showWaits,
        showAgents,
        showRepos,
        showLog,
      ]) {
        show(state);
      }
    }
    showView();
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

byId("login").addEventListener("click", ({ currentTarget }) => {
  openCommand("brk", currentTarget.dataset.command);
});
document.addEventListener("command-closed", ({ detail: hasChanged }) => {
  void refresh();
  if (hasChanged) {
    void LOADS[view]?.();
  }
});
window.addEventListener("hashchange", showView);
startCommands();
startWork();
byId("folder").addEventListener("change", () => void LOADS[view]?.());

// The address holds the key only until here, so it stays out of the history and of screenshots.
const [kind, secret] = location.hash.slice(1).split("=");
if (secret) {
  history.replaceState(null, "", "/");
}
if (kind === "key" && secret) {
  setKey(secret);
} else if (kind === "ticket" && secret) {
  await ask("/api/enter", "POST", { secret }).then(
    ({ key }) => setKey(key),
    () => undefined,
  );
}

for (;;) {
  await refresh();
  await new Promise((resolve) => {
    setTimeout(resolve, EVERY_MS);
  });
}
