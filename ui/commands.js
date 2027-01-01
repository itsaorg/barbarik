// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/* global CustomEvent, document, navigator */

import { ask, button, byId, follow, item, make, showTime } from "/shared.js";

const KINDS = {
  look: "It only looks, and changes nothing.",
  change: "It changes something. Preview shows what, and changes nothing.",
  terminal: "It needs a person in a terminal. Copy the line, and run it there.",
};

/** The commands of the chosen folder. A repo can pin its own version of vk. */
let known = { vk: [], brk: [] };
let open = null;
let running = null;
/** Whether something may be different after the dialog closes. */
let hasChanged = false;

const folder = () => byId("folder").value;
const isText = ({ flag }) => flag?.endsWith("-file") ?? false;

/** Gets the commands again, for example after another folder was chosen. */
export async function loadCommands() {
  const empty = byId("commands-empty");
  try {
    known = await ask("/api/commands", "POST", { body: { folder: folder() } });
    empty.textContent = known.problem ?? "";
    empty.hidden = !known.problem;
  } catch (error) {
    known = { vk: [], brk: [] };
    empty.textContent = error.message;
    empty.hidden = false;
  }
  showCommands();
}

function showCommands() {
  const words = byId("find").value.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = ["vk", "brk"].map((tool) => {
    const fitting = known[tool].filter(({ name, description }) => {
      const text = `${tool} ${name} ${description}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
    const lines = fitting.map(({ name, description }) =>
      item(
        button(`${tool} ${name}`, () => openCommand(tool, name)),
        description,
      ),
    );
    const list = make("ul", "", ...lines);
    list.className = "commands";
    return fitting.length > 0 ? [make("h3", tool), list] : [];
  });
  byId("command-list").replaceChildren(...groups.flat());
}

export function showJobs({ jobs }) {
  const lines = jobs.map((job) => {
    const state = job.isRunning ? "Running" : job.code === 0 ? "Done" : `Ended with ${job.code}`;
    const preview = job.mode === "preview" ? ", only a preview" : "";
    return item(
      button(job.line, () => openJob(job)),
      `${state}${preview}. ${showTime(job.startedAt)}, in ${job.folder}`,
    );
  });
  byId("jobs").replaceChildren(...(lines.length ? lines : [item(make("span", "Nothing yet."))]));
}

/** The form field of one argument or option. */
function field({ name, flag, description, takesValue = true, isRequired, isRepeatable, ...rest }) {
  const id = flag ?? name;
  const isLong = isRepeatable || isText({ flag });
  const input = make(takesValue && isLong ? "textarea" : "input");
  input.name = id;
  if (!takesValue) {
    input.type = "checkbox";
    const label = make("label", "", input, make("span", `${id}: ${description}`));
    label.className = "check";
    return label;
  }
  input.required = isRequired;
  input.placeholder = rest.default ?? "";
  input.spellcheck = isText({ flag });
  const hint = isText({ flag })
    ? "Write the text here, in Markdown"
    : isRepeatable
      ? "One on each line"
      : "";
  const notes = [isText({ flag }) ? "" : description, hint, isRequired ? "Needed" : ""]
    .filter(Boolean)
    .join(". ");
  const label = make("label", "", make("strong", id), make("small", notes), input);
  return label;
}

/** What the person wrote, as brk takes it. */
function readForm() {
  const values = {};
  for (const input of byId("fields").querySelectorAll("input, textarea")) {
    if (input.type === "checkbox") {
      if (input.checked) {
        values[input.name] = [];
      }
    } else if (input.value.trim() !== "") {
      const isOne = input.tagName === "INPUT" || input.name.endsWith("-file");
      values[input.name] = isOne
        ? [input.value.trim()]
        : input.value
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
    }
  }
  return values;
}

const quote = (word) => (/^[\w@%+=:,./\\~^-]+$/.test(word) ? word : JSON.stringify(word));

/** The line for a terminal. A long text has to go into a file there. */
function showLine() {
  const { tool, command } = open;
  const values = readForm();
  const words = command.arguments.flatMap(({ name }) => values[name] ?? []);
  const options = command.options.flatMap((option) => {
    const given = values[option.flag];
    return given && !option.takesValue
      ? [option.flag]
      : (given ?? []).flatMap((value) => [option.flag, isText(option) ? "text.md" : value]);
  });
  byId("line").textContent = [tool, command.name, ...[...words, ...options].map(quote)].join(" ");
}

function askAgain(isSure) {
  const start = byId("start");
  start.dataset.sure = String(isSure);
  start.textContent = isSure ? "Yes, run it now" : "Run";
}

function showResult(job) {
  const output = byId("output");
  const atEnd = output.scrollTop + output.clientHeight >= output.scrollHeight - 8;
  const preview = job.mode === "preview" ? " This was only a preview, and nothing changed." : "";
  byId("result").textContent = job.isRunning
    ? `Running: ${job.line}`
    : job.code === 0
      ? `Done.${preview}`
      : job.code === null
        ? "It was stopped or could not start."
        : job.code === 2
          ? "It was held back, with exit code 2. The reason is below."
          : `It failed, with exit code ${job.code}. The reason is below.`;
  byId("result").dataset.state = job.isRunning ? "works" : job.code === 0 ? "good" : "bad";
  output.hidden = job.output === "";
  output.textContent = job.output;
  if (atEnd) {
    output.scrollTop = output.scrollHeight;
  }
  byId("stop").hidden = !job.isRunning;
  for (const id of ["start", "preview"]) {
    byId(id).disabled = job.isRunning;
  }
}

async function watch(id) {
  running = id;
  try {
    await follow(id, (job) => {
      if (running === id) {
        showResult(job);
      }
    });
  } catch (error) {
    showProblem(error.message);
  }
}

function showProblem(text) {
  byId("problem").textContent = text;
  byId("problem").hidden = text === "";
}

async function run(mode) {
  askAgain(false);
  showProblem("");
  const { tool, command } = open;
  const body = {
    ...{ tool, command: command.name, folder: folder(), mode },
    ...{ values: readForm(), steps: byId("steps").checked },
  };
  try {
    const { id } = await ask("/api/run", "POST", { body });
    hasChanged ||= mode === "run" && command.kind === "change";
    await watch(id);
  } catch (error) {
    showProblem(error.message);
  }
}

function clearDialog(title, about, kind) {
  running = null;
  byId("dialog-title").textContent = title;
  byId("dialog-about").textContent = about;
  byId("dialog-kind").textContent = kind;
  byId("result").textContent = "";
  byId("output").hidden = true;
  byId("output").textContent = "";
  byId("stop").hidden = true;
  showProblem("");
  askAgain(false);
  for (const id of ["start", "preview"]) {
    byId(id).disabled = false;
  }
}

/** Opens the form of a command. `values` fills fields in, by argument name or option flag. */
export function openCommand(tool, name, values = {}) {
  const command = known[tool].find((one) => one.name === name);
  if (!command) {
    const message = byId("message");
    message.textContent = known.problem ?? `${tool} ${name} is not there.`;
    message.hidden = false;
    return;
  }
  open = { tool, command };
  clearDialog(`${tool} ${name}`, `${command.description}.`, KINDS[command.kind]);
  const needed = command.options.filter(({ isRequired }) => isRequired);
  const others = command.options.filter(({ isRequired }) => !isRequired);
  const more = make("details", "", make("summary", "More options"), ...others.map(field));
  byId("fields").replaceChildren(
    ...[...command.arguments, ...needed].map(field),
    ...(others.length > 0 ? [more] : []),
  );
  for (const input of byId("fields").querySelectorAll("input, textarea")) {
    const given = values[input.name];
    if (given !== undefined) {
      if (input.type === "checkbox") {
        input.checked = true;
      } else {
        input.value = given;
      }
      more.open ||= more.contains(input);
    }
  }
  const isTerminal = command.kind === "terminal";
  byId("preview").hidden = command.kind !== "change";
  byId("start").hidden = isTerminal;
  byId("steps-field").hidden = isTerminal;
  byId("copy").hidden = false;
  showLine();
  byId("dialog").showModal();
}

/** Opens a command that was started before, without its form. */
function openJob(job) {
  open = null;
  clearDialog(job.line, `In ${job.folder}`, "");
  byId("fields").replaceChildren();
  byId("line").textContent = job.line;
  for (const id of ["preview", "start", "steps-field"]) {
    byId(id).hidden = true;
  }
  byId("dialog").showModal();
  void watch(job.id);
}

/** Connects the buttons of this part. They stay, so once is enough. */
export function startCommands() {
  byId("find").addEventListener("input", showCommands);
  byId("folder").addEventListener("change", () => void loadCommands());
  byId("fields").addEventListener("input", () => {
    askAgain(false);
    showLine();
  });
  byId("preview").addEventListener("click", () => {
    if (byId("form").reportValidity()) {
      void run("preview");
    }
  });
  byId("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const isSure = byId("start").dataset.sure === "true";
    if (open.command.kind === "change" && !isSure) {
      askAgain(true);
    } else {
      void run("run");
    }
  });
  byId("stop").addEventListener("click", () => void ask(`/api/stop/${running}`, "POST"));
  byId("close").addEventListener("click", () => byId("dialog").close());
  byId("dialog").addEventListener("close", () => {
    running = null;
    document.dispatchEvent(new CustomEvent("command-closed", { detail: hasChanged }));
    hasChanged = false;
  });
  byId("copy").addEventListener("click", async () => {
    await navigator.clipboard.writeText(byId("line").textContent);
    byId("copy").textContent = "Copied";
  });
  byId("dialog").addEventListener("input", () => (byId("copy").textContent = "Copy"));
}
