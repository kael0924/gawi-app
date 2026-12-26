"use client";
import { Eye, EyeOff } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";

/**
 * A password field with a show/hide button. The button is a real toggle (aria-pressed, a label that says what it
 * does) and sits outside the tab order of the form's submit flow only by position: it stays keyboard reachable.
 * Showing the password never changes autocomplete, so password managers keep working.
 */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <InputGroup className={className}>
      <InputGroupInput {...props} type={shown ? "text" : "password"} spellCheck={false} autoCapitalize="none" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          // A bigger target on touch screens; the input's height stays the same.
          className="size-8 md:size-6"
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          aria-controls={props.id}
          onClick={() => setShown((s) => !s)}
        >
          {shown ? <EyeOff /> : <Eye />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
