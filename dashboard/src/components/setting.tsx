// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import type { ReactNode } from "react";

/** One line of the settings: what it does, and its control. */
export const Setting = ({
  title,
  about,
  children,
}: {
  title: string;
  about: string;
  children: ReactNode;
}) => (
  <div className="setting">
    <div>
      <h3>{title}</h3>
      <p className="quiet">{about}</p>
    </div>
    <div className="setting-control">{children}</div>
  </div>
);

/** On or off, at once. */
export const Switch = ({
  label,
  isOn,
  isBusy = false,
  onChange,
}: {
  label: string;
  isOn: boolean;
  isBusy?: boolean;
  onChange: (isOn: boolean) => void;
}) => (
  <button
    type="button"
    role="switch"
    className="toggle"
    aria-checked={isOn}
    aria-label={label}
    disabled={isBusy}
    onClick={() => {
      onChange(!isOn);
    }}
  >
    <span aria-hidden="true" />
  </button>
);

/** A number that is saved when the person leaves the field, or presses Enter. */
export const NumberField = ({
  label,
  value,
  min,
  max,
  onSave,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onSave: (value: number) => void;
}) => (
  <input
    // A new value from outside starts the field again.
    key={value}
    type="number"
    aria-label={label}
    defaultValue={value}
    min={min}
    max={max}
    onKeyDown={({ key, currentTarget }) => {
      if (key === "Enter") {
        currentTarget.blur();
      }
    }}
    onBlur={({ currentTarget }) => {
      const next = currentTarget.valueAsNumber;
      if (!currentTarget.reportValidity() || Number.isNaN(next)) {
        currentTarget.value = String(value);
      } else if (next !== value) {
        onSave(next);
      }
    }}
  />
);
