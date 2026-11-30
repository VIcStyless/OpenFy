"use client";
import { use } from "react";
import { Collection } from "../../collection";

export default function MoodPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Collection kind="mood" slug={use(params).slug} />;
}
