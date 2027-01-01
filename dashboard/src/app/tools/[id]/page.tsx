// Copyright 2026 Astitv Singh <https://github.com/astitvsingh>.
// SPDX-License-Identifier: Apache-2.0

import type { Metadata } from "next";
import { ToolView } from "@/components/tool-view";
import { TOOL_PAGES } from "@/lib/tools";

interface Props {
  params: Promise<{ id: string }>;
}

export const dynamicParams = false;

export const generateStaticParams = (): { id: string }[] => TOOL_PAGES.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: TOOL_PAGES.find((page) => page.id === id)?.title ?? "Tool" };
}

export default async function Tool({ params }: Props) {
  return <ToolView id={(await params).id} />;
}
