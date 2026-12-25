"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DiaryView } from "./diary-view";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function DiaryRoute() {
  const { date } = useParams<{ date: string }>();
  if (!DATE.test(date) || Number.isNaN(Date.parse(date)))
    return (
      <div className="mx-auto grid max-w-md gap-2 py-14 text-center">
        <p className="font-medium">That isn't a date</p>
        <Link href="/diary" className="text-muted-foreground text-sm underline">
          Go to today
        </Link>
      </div>
    );
  return <DiaryView date={date} />;
}
