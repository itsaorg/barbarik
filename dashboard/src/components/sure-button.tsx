// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

"use client";

import { useEffect, useState, type ReactNode } from "react";

const SURE_MS = 5000;

/** A button for something that stays. The second click within a few seconds does it. */
export function SureButton({
  onSure,
  children,
  question = "Yes, do it",
  className,
  disabled = false,
  label,
}: {
  onSure: () => void;
  children: ReactNode;
  question?: string;
  className?: string;
  disabled?: boolean;
  label?: string;
}) {
  const [isSure, setSure] = useState(false);
  useEffect(() => {
    if (!isSure) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setSure(false);
    }, SURE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isSure]);
  return (
    <button
      type="button"
      className={isSure ? undefined : className}
      disabled={disabled}
      aria-label={label && (isSure ? `${question}: ${label}` : label)}
      onClick={() => {
        setSure(!isSure);
        if (isSure) {
          onSure();
        }
      }}
    >
      {isSure ? question : children}
    </button>
  );
}
