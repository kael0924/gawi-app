"use client";
import { draftFromAi, formatPesos, parseQuickAdd, parseQuickLog, type QuickLogDraft } from "@gawi/validation";
import { Mic, MicOff } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { useAccounts, useCategories } from "@/features/money/api";
import { useCreateTask } from "@/features/tasks/api";
import type { TrackerCard } from "@/features/trackers/api";
import { fmt } from "@/features/trackers/display";
import { resetTime, useAiStatus, useAskAi } from "@/lib/ai";
import { usePreferences } from "@/lib/preferences";

// Minimal typing for the browser speech API (Chrome and Safari prefix it).
type Recognition = {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};
const speechCtor = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => Recognition) | null;
};

/** Type or say one line ("grab 180", "water 500ml", "lunch chickenjoy"); Gawi opens the right form filled in. */
export function QuickLogInput({
  ws,
  personal,
  today,
  trackers,
  trackersReady,
  onDraft,
}: {
  ws: string;
  personal: boolean;
  today: string;
  trackers: TrackerCard[];
  trackersReady: boolean;
  onDraft: (d: Exclude<QuickLogDraft, { kind: "task" | "unknown" }>) => void;
}) {
  const accounts = useAccounts(ws);
  const categories = useCategories(ws);
  const createTask = useCreateTask(ws);
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const [canSpeak, setCanSpeak] = useState(false);
  const aiOn = usePreferences().aiAssist;
  const ai = useAiStatus().data;
  const ask = useAskAi();
  /** Gemini's answer, kept only while the text is the line it answered. */
  const [aiDraft, setAiDraft] = useState<{ text: string; draft: QuickLogDraft } | null>(null);
  useEffect(() => setCanSpeak(!!speechCtor()), []);
  useEffect(() => () => rec.current?.stop(), []);

  // Parse only once everything it matches against has loaded, so "2 baso tubig" never reads as ₱2.
  const ready = accounts.isSuccess && categories.isSuccess && (!personal || trackersReady);
  const accs = accounts.data ?? [];
  const cats = categories.data ?? [];
  const ctx = { trackers: personal ? trackers : [], accounts: accs.filter((a) => !a.archived), categories: cats };
  let draft: QuickLogDraft = { kind: "unknown" };
  const fromAi = aiDraft !== null && aiDraft.text === text;
  if (ready && text.trim()) {
    draft = parseQuickLog(text, ctx);
    if (draft.kind === "unknown" && fromAi) draft = aiDraft.draft;
    if (draft.kind === "food" && !personal) draft = { kind: "unknown" };
  }
  const canAsk = ready && aiOn && !!ai?.available && draft.kind === "unknown" && !fromAi && text.trim().length > 0;
  const askGemini = () => {
    const line = text;
    ask.mutate(
      {
        text: line.slice(0, 300),
        context: {
          trackers: ctx.trackers.slice(0, 50).map((t) => ({ name: t.name, unit: t.unit, type: t.type })),
          accounts: ctx.accounts.slice(0, 50).map((a) => a.name),
          categories: ctx.categories
            .filter((c): c is typeof c & { kind: "expense" | "income" } => c.kind === "expense" || c.kind === "income")
            .slice(0, 100)
            .map((c) => ({ name: c.name, kind: c.kind })),
        },
      },
      { onSuccess: (r) => setAiDraft({ text: line, draft: draftFromAi(r.result, ctx) }) },
    );
  };

  const describe = (d: QuickLogDraft): string => {
    const day = "daysAgo" in d && d.daysAgo ? ", yesterday" : "";
    switch (d.kind) {
      case "money": {
        const acct = accs.find((a) => a.id === d.accountId);
        const cat = cats.find((c) => c.id === d.categoryId);
        const parts = [
          `${d.type === "income" ? "Income" : "Expense"} ${formatPesos(d.amount, { currency: acct?.currency ?? "PHP" })}`,
          d.payee,
          cat?.name,
          acct && `from ${acct.name}`,
        ].filter(Boolean);
        return parts.join(", ") + day;
      }
      case "tracker": {
        const t = trackers.find((x) => x.id === d.trackerId)!;
        return `${t.name}${d.value != null ? `: ${fmt(t, d.value)}` : ", amount to fill in"}${day}`;
      }
      case "food":
        return `Food: search "${d.query}"${d.servings !== 1 ? `, ${d.servings} servings` : ""}${d.meal ? ` for ${d.meal}` : ""}${day}`;
      case "task": {
        const p = parseQuickAdd(d.text, today);
        return `Task: ${p.title}${p.dueDate ? ` (due ${p.dueDate})` : ""}`;
      }
      default:
        return "";
    }
  };

  const go = () => {
    if (draft.kind === "unknown") return;
    if (draft.kind === "task") {
      const p = parseQuickAdd(draft.text, today);
      if (!p.title) return;
      createTask.mutate(
        {
          title: p.title,
          dueDate: p.dueDate,
          dueTime: p.dueTime,
          priority: p.priority,
          listId: null,
          recurrence: p.recurrence,
        },
        { onSuccess: () => setText("") },
      );
      return;
    }
    onDraft(draft);
    setText("");
  };

  const toggleMic = () => {
    if (listening) return rec.current?.stop();
    const Ctor = speechCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = "fil-PH"; // Filipino with English mixed in; Chrome and Safari both accept it
    r.interimResults = true;
    r.onresult = (e) => setText(Array.from(e.results, (x) => x[0]?.transcript ?? "").join(" "));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  const hint = !text.trim()
    ? null
    : !ready
      ? "Loading your accounts and trackers…"
      : draft.kind === "unknown"
        ? fromAi
          ? "Gemini wasn't sure either. Try a shorter line, or pick a form below."
          : personal
            ? 'Not sure what that is. Try "grab 180", "water 500ml", "tulog 7h" or "lunch chickenjoy".'
            : 'Not sure what that is. Try "grab 180" or "todo pay rent friday".'
        : `${fromAi ? "Gemini read it as: " : ""}${describe(draft)}`;

  return (
    <section aria-label="Type it" className="grid gap-2 px-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
        className="grid gap-2"
      >
        <InputGroup className="h-10">
          <InputGroupInput
            aria-label="What happened?"
            placeholder={personal ? "grab 180, water 500ml, lunch chickenjoy" : "grab 180, todo pay rent friday"}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            enterKeyHint="go"
          />
          {canSpeak && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={listening ? "Stop listening" : "Say it"}
                aria-pressed={listening}
                onClick={toggleMic}
                className={listening ? "text-destructive" : undefined}
              >
                {listening ? <MicOff /> : <Mic />}
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
        {hint && (
          <div className="flex items-center gap-2">
            <p aria-live="polite" className="min-w-0 flex-1 text-muted-foreground text-sm">
              {hint}
            </p>
            {ready && draft.kind !== "unknown" && (
              <Button type="submit" size="sm" disabled={createTask.isPending}>
                {draft.kind === "task" ? "Add task" : "Review"}
              </Button>
            )}
            {canAsk && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={askGemini}
                disabled={ask.isPending || (ai?.left ?? 0) <= 0}
              >
                {ask.isPending ? "Asking…" : "Ask Gemini"}
              </Button>
            )}
          </div>
        )}
        {canAsk && (
          <p className="text-muted-foreground text-xs">
            {ask.isError
              ? ask.error.message
              : (ai?.left ?? 0) > 0
                ? `Sends this line to Google. ${ai?.left} left today.`
                : `No Gemini lookups left today. More at ${resetTime(ai?.resetsAt)}.`}
          </p>
        )}
        {ready && !aiOn && ai?.available && draft.kind === "unknown" && text.trim().length > 12 && (
          <p className="text-muted-foreground text-xs">
            Longer sentences can go to Gemini if you turn on the helper in{" "}
            <Link href="/settings/quick-log" className="underline underline-offset-4">
              Settings
            </Link>
            .
          </p>
        )}
      </form>
      {canSpeak && (listening || !text) && (
        <p className="text-muted-foreground text-xs">
          Typing stays in Gawi unless you tap Ask Gemini. The microphone uses your browser's speech service (Google in
          Chrome, Apple in Safari).
        </p>
      )}
    </section>
  );
}
