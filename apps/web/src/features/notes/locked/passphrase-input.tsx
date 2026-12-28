"use client";
import { Eye, EyeOff } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";

/**
 * A passphrase field for locked notes: 44px tall, 16px text (no zoom on phones), and a show/hide toggle that is a
 * real button (aria-pressed, a label that says what it does). Pass autoComplete "new-password" when choosing one and
 * "current-password" when unlocking, so password managers do the right thing.
 */
export function PassphraseInput({
  className,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { autoComplete: "new-password" | "current-password" }) {
  const [shown, setShown] = useState(false);
  return (
    <InputGroup className={cn("h-11", className)}>
      <InputGroupInput
        {...props}
        type={shown ? "text" : "password"}
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        className="h-full text-base md:text-base"
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-sm"
          className="size-11 sm:size-9"
          aria-label={shown ? "Hide passphrase" : "Show passphrase"}
          aria-pressed={shown}
          aria-controls={props.id}
          onClick={() => setShown((s) => !s)}
          disabled={props.disabled}
        >
          {shown ? <EyeOff /> : <Eye />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A small error or hint line under a field, read out when it changes. */
export function FieldMessage({
  id,
  tone = "error",
  children,
}: {
  id?: string;
  tone?: "error" | "muted";
  children?: string;
}) {
  return (
    <p
      id={id}
      aria-live="polite"
      className={cn("min-h-5 text-[13px]", tone === "error" ? "text-destructive-text" : "text-muted-foreground")}
    >
      {children}
    </p>
  );
}
