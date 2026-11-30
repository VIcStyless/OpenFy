"use client";
import { use } from "react";
import { Collection } from "../../collection";

export default function GenrePage({ params }: { params: Promise<{ slug: string }> }) {
  return <Collection kind="genre" slug={use(params).slug} />;
}
