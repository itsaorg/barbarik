// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Eye, Play, Square, X } from "lucide-react";
import { ask, follow } from "@/lib/api";
import { showLine } from "@/lib/format";
import { askAgain, closeSheet, usePanel, type Sheet } from "@/lib/store";
import type { Argument, CommandInfo, JobDetail, Option } from "@/lib/types";

const KINDS = {
  look: "It only looks, and changes nothing.",
  change: "It changes something. Preview shows what, and changes nothing.",
  terminal: "It needs a person in a terminal. Copy the line, and run it there.",
};

/** What the person wrote, by the name of an argument or the flag of an option. */
type Values = Record<string, string>;

/** An option that takes a file gets a text here, and brk keeps it in a file for the command. */
const isText = (flag: string): boolean => flag.endsWith("-file");

const linesOf = (text: string): string[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** The form as brk takes it. A flag without a value has an empty list. */
function toRequest({ arguments: args, options }: CommandInfo, values: Values) {
  const sent: Record<string, string[]> = {};
  for (const [name, text] of Object.entries(values)) {
    const option = options.find(({ flag }) => flag === name);
    const isRepeatable = (option ?? args.find((one) => one.name === name))?.isRepeatable;
    if (option && !option.takesValue) {
      sent[name] = [];
    } else if (text.trim() !== "") {
      sent[name] = isRepeatable ? linesOf(text) : [text.trim()];
    }
  }
  return sent;
}

/** The line for a terminal. A long text has to go into a file there. */
function toLine(tool: string, command: CommandInfo, values: Values): string {
  const sent = toRequest(command, values);
  const words = command.arguments.flatMap(({ name }) => sent[name] ?? []);
  const options = command.options.flatMap(({ flag, takesValue }) => {
    const given = sent[flag];
    return given && !takesValue
      ? [flag]
      : (given ?? []).flatMap((value) => [flag, isText(flag) ? "text.md" : value]);
  });
  return showLine([tool, ...command.name.split(" "), ...words, ...options]);
}

function Field({
  item,
  value,
  onChange,
}: {
  item: Argument | Option;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const option = "flag" in item ? item : null;
  const name = "flag" in item ? item.flag : item.name;
  if (option && !option.takesValue) {
    return (
      <label className="check">
        <input
          type="checkbox"
          checked={value !== undefined}
          onChange={({ currentTarget }) => {
            onChange(currentTarget.checked ? "" : undefined);
          }}
        />
        <span>
          <code>{name}</code> {item.description}
        </span>
      </label>
    );
  }
  const isLong = item.isRepeatable || isText(name);
  const notes = [
    isText(name) ? "Write the text here, in Markdown" : item.description,
    item.isRepeatable ? "One on each line" : "",
    item.isRequired ? "Needed" : "",
  ].filter(Boolean);
  const common = {
    value: value ?? "",
    required: item.isRequired,
    placeholder: option?.default ?? "",
    spellCheck: isText(name),
  };
  return (
    <label className="field">
      <strong>{name}</strong>
      <small>{notes.join(". ")}</small>
      {isLong ? (
        <textarea
          {...common}
          rows={isText(name) ? 8 : 2}
          onChange={({ currentTarget }) => {
            onChange(currentTarget.value);
          }}
        />
      ) : (
        <input
          {...common}
          onChange={({ currentTarget }) => {
            onChange(currentTarget.value);
          }}
        />
      )}
    </label>
  );
}

const resultOf = ({ isRunning, code, mode }: JobDetail): [tone: string, text: string] =>
  isRunning
    ? ["busy", "Running..."]
    : code === 0
      ? [
          "good",
          mode === "preview" ? "Done. This was only a preview, and nothing changed." : "Done.",
        ]
      : code === null
        ? ["bad", "It was stopped or could not start."]
        : code === 2
          ? ["warn", "It was held back, with exit code 2. The reason is below."]
          : ["bad", `It failed, with exit code ${String(code)}. The reason is below.`];

/** The output of a run, as it comes. */
function Output({ job }: { job: JobDetail }) {
  const box = useRef<HTMLPreElement>(null);
  const isAtEnd = useRef(true);
  const [tone, text] = resultOf(job);
  useEffect(() => {
    if (box.current && isAtEnd.current) {
      box.current.scrollTop = box.current.scrollHeight;
    }
  }, [job.output]);
  return (
    <div className="result">
      <p role="status" data-tone={tone}>
        {text}
      </p>
      {job.output !== "" && (
        <pre
          ref={box}
          tabIndex={0}
          aria-label="Output"
          onScroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
            isAtEnd.current = scrollTop + clientHeight >= scrollHeight - 8;
          }}
        >
          {job.output}
        </pre>
      )}
    </div>
  );
}

function CopyLine({ line }: { line: string }) {
  const [copied, setCopied] = useState("");
  return (
    <p className="line">
      <code>{line}</code>
      <button
        type="button"
        className="plain"
        onClick={() => {
          void navigator.clipboard.writeText(line).then(() => {
            setCopied(line);
          });
        }}
      >
        <Copy aria-hidden /> {copied === line ? "Copied" : "Copy"}
      </button>
    </p>
  );
}

/** Follows a run until it ends or the sheet closes. */
function useJob(first: number | null) {
  const [id, setId] = useState(first);
  const [job, setJob] = useState<JobDetail | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (id === null) {
      return undefined;
    }
    let isOpen = true;
    follow(id, (next) => {
      if (isOpen) {
        setJob(next);
      }
      return isOpen;
    }).catch((error: unknown) => {
      if (isOpen) {
        setProblem(error instanceof Error ? error.message : String(error));
      }
    });
    return () => {
      isOpen = false;
    };
  }, [id]);
  return { job, problem, setId, setProblem };
}

const StopButton = ({ job }: { job: JobDetail }) =>
  job.isRunning ? (
    <button
      type="button"
      className="plain"
      onClick={() => {
        void ask(`/api/stop/${String(job.id)}`, "POST").catch(() => undefined);
      }}
    >
      <Square aria-hidden /> Stop
    </button>
  ) : null;

function CommandForm({
  sheet,
  command,
  onChanged,
}: {
  sheet: Extract<Sheet, { kind: "form" }>;
  command: CommandInfo;
  onChanged: () => void;
}) {
  const folder = usePanel((panel) => panel.folder);
  const [values, setValues] = useState<Values>(sheet.values);
  const [steps, setSteps] = useState(false);
  const [isSure, setSure] = useState(false);
  const { job, problem, setId, setProblem } = useJob(null);
  const isBusy = job?.isRunning ?? false;
  const { kind } = command;
  const change = (name: string) => (value: string | undefined) => {
    setSure(false);
    setValues((old) => {
      const rest = Object.entries(old).filter(([key]) => key !== name);
      return Object.fromEntries(value === undefined ? rest : [...rest, [name, value]]);
    });
  };
  const run = async (mode: "preview" | "run"): Promise<void> => {
    setSure(false);
    setProblem("");
    const body = {
      ...{ tool: sheet.tool, command: command.name, folder, mode, steps },
      values: toRequest(command, values),
    };
    try {
      const { id } = await ask<{ id: number }>("/api/run", "POST", { body });
      if (mode === "run" && kind === "change") {
        onChanged();
      }
      setId(id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    }
  };
  const field = (item: Argument | Option) => {
    const name = "flag" in item ? item.flag : item.name;
    return <Field key={name} item={item} value={values[name]} onChange={change(name)} />;
  };
  const needed = command.options.filter(({ isRequired }) => isRequired);
  const others = command.options.filter(({ isRequired }) => !isRequired);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const { submitter } = event.nativeEvent;
        if (submitter?.getAttribute("value") === "preview") {
          void run("preview");
        } else if (kind === "change" && !isSure) {
          setSure(true);
        } else if (kind !== "terminal") {
          void run("run");
        }
      }}
    >
      <p>{command.description}.</p>
      <p className="quiet">{KINDS[kind]}</p>
      {[...command.arguments, ...needed].map(field)}
      {others.length > 0 && (
        <details open={others.some(({ flag }) => sheet.values[flag] !== undefined)}>
          <summary>More options</summary>
          {others.map(field)}
        </details>
      )}
      {kind !== "terminal" && (
        <label className="check">
          <input
            type="checkbox"
            checked={steps}
            onChange={({ currentTarget }) => {
              setSteps(currentTarget.checked);
            }}
          />
          Show every program that runs
        </label>
      )}
      <CopyLine line={toLine(sheet.tool, command, values)} />
      {problem !== "" && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="buttons">
        {kind === "change" && (
          <button type="submit" value="preview" className="plain" disabled={isBusy}>
            <Eye aria-hidden /> Preview
          </button>
        )}
        {kind !== "terminal" && (
          <button type="submit" value="run" disabled={isBusy} data-sure={isSure}>
            <Play aria-hidden /> {isSure ? "Yes, run it now" : "Run"}
          </button>
        )}
        {job && <StopButton job={job} />}
      </div>
      {job && <Output job={job} />}
    </form>
  );
}

/** A run that started before, without its form. */
function JobView({ sheet }: { sheet: Extract<Sheet, { kind: "job" }> }) {
  const { job, problem } = useJob(sheet.job.id);
  return (
    <div>
      <p className="quiet">In {sheet.job.folder}</p>
      <CopyLine line={sheet.job.line} />
      {problem !== "" && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {job && (
        <>
          <div className="buttons">
            <StopButton job={job} />
          </div>
          <Output job={job} />
        </>
      )}
    </div>
  );
}

/** The sheet at the side: the form of a command, and what it prints. */
export function CommandSheet() {
  const sheet = usePanel((panel) => panel.sheet);
  const commands = usePanel((panel) => panel.commands);
  const dialog = useRef<HTMLDialogElement>(null);
  const hasChanged = useRef(false);
  useEffect(() => {
    if (sheet) {
      dialog.current?.showModal();
      dialog.current?.querySelector<HTMLElement>("form input, form textarea")?.focus();
    }
  }, [sheet]);
  const command =
    sheet?.kind === "form"
      ? commands[sheet.tool].find(({ name }) => name === sheet.name)
      : undefined;
  const title = sheet?.kind === "form" ? `${sheet.tool} ${sheet.name}` : sheet?.job.line;
  return (
    <dialog
      ref={dialog}
      className="sheet"
      aria-labelledby="sheet-title"
      onClose={() => {
        closeSheet();
        if (hasChanged.current) {
          hasChanged.current = false;
          askAgain();
        }
      }}
    >
      {sheet && (
        <>
          <header className="panel-head">
            <h2 id="sheet-title">{title}</h2>
            <button
              type="button"
              className="plain"
              onClick={() => {
                dialog.current?.close();
              }}
            >
              <X aria-hidden /> Close
            </button>
          </header>
          {sheet.kind === "job" && <JobView sheet={sheet} />}
          {sheet.kind === "form" && command && (
            <CommandForm
              sheet={sheet}
              command={command}
              onChanged={() => {
                hasChanged.current = true;
              }}
            />
          )}
          {sheet.kind === "form" && !command && (
            <p role="alert">
              {commands.problem ?? "This command is not there. The repo may pin an older version."}
            </p>
          )}
        </>
      )}
    </dialog>
  );
}
