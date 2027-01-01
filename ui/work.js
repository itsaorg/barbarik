// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import { openCommand } from "/commands.js";
import { ask, button, byId, follow, item, link, make } from "/shared.js";

/** From an idea to a release, in the order of the guide. */
const STEPS = [
  ["Write an issue", "gh:issue:create", "Say what should change"],
  ["Start a branch", "gf:feature:start", "Your own line of work, from the newest develop"],
  ["Run the checks", "check", "The same ones that GitHub runs"],
  ["Commit", "git:commit", "Save your work with a message", { "--all": "" }],
  ["Describe the change", "changeset:add", "For the changelog that your users read"],
  ["Open the pull request", "gf:feature:publish", "Push the branch and ask for a review"],
  ["Review and merge", "gh:pr:review:merge", "Only when its checks are green"],
  ["Start a release", "gf:release:start", "A new version, from develop"],
];
const DEVICE = [
  ["Install tools", "vk", "machine install", "Everything that is missing"],
  ["Update tools", "vk", "machine update", "To their newest versions"],
  ["Sign in", "vk", "machine signin", "To GitHub and your agents"],
  ["Create an SSH key", "vk", "machine ssh", "And sign your commits with it"],
  ["Change what agents may use", "brk", "device set", "Plans, runs a day and hours"],
  ["Watch this repo", "brk", "watch add", "Let agents work on your cards here"],
  ["See local models", "brk", "models:list", "The ones that fit this device"],
  ["See the regular work", "brk", "schedule list", "What runs by itself, and when"],
];
const STATES = { ok: "Good", warn: "Look at this", fail: "Needs a repair" };
const CHECKS = { green: "Checks passed", failed: "A check failed", pending: "Checks run" };
const STATUS_ORDER = ["in-progress", "in-review", "ready", "blocked", "backlog"];

/** Asks a command that only looks, and gives its JSON. */
async function question(command, tool = "vk") {
  const folder = byId("folder").value;
  const body = { tool, command, folder, values: {}, mode: "data", steps: false };
  const { id } = await ask("/api/run", "POST", { body });
  const { data, output } = await follow(id);
  if (!data) {
    throw new Error(output || "No answer came.");
  }
  if (data.error) {
    throw new Error(data.error.message);
  }
  return data;
}

const actionItem = (title, more, action) => item(button(title, action), more);

/** Fills a list, or says why it is empty. */
async function fill(id, empty, load) {
  const list = byId(id);
  list.setAttribute("aria-busy", "true");
  if (list.children.length === 0) {
    list.replaceChildren(item(make("span", "Looking...")));
  }
  const folder = byId("folder").value;
  let lines;
  try {
    lines = await load();
  } catch (error) {
    lines = [item(make("span", error.message))];
  }
  // Another folder was chosen meanwhile, and its own answer comes.
  if (folder === byId("folder").value) {
    list.replaceChildren(...(lines.length > 0 ? lines : [item(make("span", empty))]));
    list.setAttribute("aria-busy", "false");
  }
}

/** A line with buttons for the next steps. */
function row(title, more, ...buttons) {
  const line = item(title, more);
  const actions = make("span", "", ...buttons);
  actions.className = "actions";
  line.append(actions);
  return line;
}

const slug = (title) =>
  title
    .normalize("NFKD")
    .toLowerCase()
    .replace(/^[^a-z0-9]*(?:fr|bug|feat|fix|chore|docs)?:\s*/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36)
    .replace(/-[^-]*$/, (end) => (title.length > 36 ? "" : end));

async function loadCards(repo) {
  const { cards } = await question("gh:issue:list");
  return cards
    .filter((card) => card.repo.toLowerCase() === repo.toLowerCase())
    .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status))
    .map(({ number, title, url, status, assignees }) => {
      const people =
        assignees.length > 0 ? `, ${assignees.map((who) => `@${who}`).join(", ")}` : "";
      const number_ = String(number);
      return row(
        link(`#${number_} ${title}`, url),
        `${status ?? "No status"}${people}`,
        button("Start a branch", () =>
          openCommand("vk", "gf:feature:start", {
            name: `${number_}-${slug(title)}`,
            "--issue": number_,
          }),
        ),
        button("Move", () => openCommand("vk", "gh:issue:move", { number: number_ })),
      );
    });
}

async function loadPulls() {
  const { pulls } = await question("gh:pr:list");
  return pulls.map(({ number, title, url, checkState, review, conflict, draft }) => {
    const notes = [
      draft ? "Draft" : "",
      CHECKS[checkState] ?? "No checks",
      conflict ? "Has a conflict" : "",
      review === "approved" ? "Approved" : "",
      review === "changes-requested" ? "Changes requested" : "",
    ];
    const values = { number: String(number) };
    return row(
      link(`#${number} ${title}`, url),
      notes.filter(Boolean).join(". "),
      button("Show the checks", () => openCommand("vk", "gh:pr:checks", values)),
      button("Review and merge", () => openCommand("vk", "gh:pr:review:merge", values)),
    );
  });
}

/** Shows the cards and pull requests of the chosen folder. Each look asks GitHub. */
export async function loadRepo() {
  let repo = null;
  const about = byId("repo-about");
  const folder = byId("folder").value;
  try {
    const info = await question("info");
    repo = info.owner && info.repo ? `${info.owner}/${info.repo}` : null;
    if (folder !== byId("folder").value) {
      return;
    }
    about.textContent = repo ? "" : "This folder has no repo on GitHub, so there are no cards.";
  } catch (error) {
    about.textContent = error.message;
  }
  about.hidden = about.textContent === "";
  byId("pulls-part").hidden = repo === null;
  byId("cards-part").hidden = repo === null;
  if (repo === null) {
    return;
  }
  byId("cards-title").textContent = `Open cards of ${repo}`;
  await Promise.all([
    fill("cards", "No card is open.", () => loadCards(repo)),
    fill("pulls", "No pull request is open.", loadPulls),
  ]);
}

/** Checks this device. The problems come first. */
export const loadDevice = () =>
  fill("checks", "Nothing to check.", async () => {
    const { checks } = await question("doctor");
    const order = Object.keys(STATES).reverse();
    return checks
      .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state))
      .map(({ id, state, detail, fix }) => {
        const mark = make("strong", STATES[state] ?? state);
        mark.className = "mark";
        mark.dataset.state = state;
        const line = item(make("span", "", mark, ` ${detail}`), id);
        if (fix) {
          line.append(make("code", fix));
        }
        return line;
      });
  });

/** Connects the buttons of this part. */
export function startWork() {
  byId("steps-list").replaceChildren(
    ...STEPS.map(([title, name, more, values]) =>
      actionItem(title, more, () => openCommand("vk", name, values)),
    ),
  );
  byId("device-actions").replaceChildren(
    ...DEVICE.map(([title, tool, name, more]) =>
      actionItem(title, more, () => openCommand(tool, name)),
    ),
  );
  byId("repo-again").addEventListener("click", () => void loadRepo());
  byId("device-again").addEventListener("click", () => void loadDevice());
}
