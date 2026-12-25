"use client";
import { useParams } from "next/navigation";
import { NotesView } from "./notes-view";

export function NoteRoute() {
  const { id } = useParams<{ id: string }>();
  return <NotesView selectedId={id} />;
}
