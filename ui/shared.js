// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

/* global document, fetch, sessionStorage, setTimeout */

const POLL_MS = 400;

export const byId = (id) => document.getElementById(id);

/** Makes an element. Texts come from GitHub and from agents, so they never become HTML. */
export function make(tag, text = "", ...children) {
  const element = document.createElement(tag);
  element.textContent = text;
  element.append(...children);
  return element;
}

/** A link to GitHub, or only the text for every other address. */
export function link(text, url) {
  if (!/^https:\/\/github\.com\//.test(url ?? "")) {
    return make("span", text);
  }
  const element = make("a", text);
  element.href = url;
  element.target = "_blank";
  element.rel = "noreferrer";
  return element;
}

export function button(text, action) {
  const element = make("button", text);
  element.type = "button";
  element.addEventListener("click", action);
  return element;
}

export const showTime = (at) =>
  new Date(at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** One line with a smaller one below it. */
export const item = (main, more) => make("li", "", main, ...(more ? [make("small", more)] : []));

let key = sessionStorage.getItem("key");

export function setKey(value) {
  key = value;
  sessionStorage.setItem("key", value ?? "");
}

/** Asks brk. The key goes into a header, which no other website can send. */
export async function ask(path, method = "GET", { secret = key, body } = {}) {
  const response = await fetch(path, {
    method,
    headers: { "x-brk-key": secret ?? "" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const answer = await response.json();
  if (!response.ok) {
    throw new Error(answer.error);
  }
  return answer;
}

/** Waits for a command that runs. `onChange` sees it after each look. */
export async function follow(id, onChange = () => undefined) {
  for (;;) {
    const job = await ask(`/api/job/${id}`);
    onChange(job);
    if (!job.isRunning) {
      return job;
    }
    await new Promise((resolve) => {
      setTimeout(resolve, POLL_MS);
    });
  }
}
