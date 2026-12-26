"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SettingsCard } from "@/components/common/skeletons";
import { PersonAvatar } from "@/components/shell/avatars";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { removePicture } from "@/features/files/api";
import { PicturePicker } from "@/features/files/picture-picker";
import { VerifyEmailButton } from "@/features/workspaces/invite-view";
import { useMe } from "@/lib/api";
import { call, client } from "@/lib/client";
import { useQuery } from "@/lib/query";
import { cn } from "@/lib/utils";
import { Section, SettingsHeader } from "./parts";

const useTimeZones = () =>
  useQuery({ queryKey: ["timezones"], queryFn: () => call(client.api.me.timezones.$get()), staleTime: Infinity });

function TimeZonePicker({ value, onChange }: { value: string; onChange: (tz: string) => void }) {
  const zones = useTimeZones();
  const [open, setOpen] = useState(false);
  const current = zones.data?.find((z) => z.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id="pf-tz"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">{current ? `${current.id.replaceAll("_", " ")} (${current.offset})` : value}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command>
          <CommandInput placeholder="Search a city or region" />
          <CommandList>
            <CommandEmpty>No timezone matches.</CommandEmpty>
            {zones.data?.map((z) => (
              <CommandItem
                key={z.id}
                value={`${z.id} ${z.id.replaceAll("_", " ")} ${z.offset}`}
                onSelect={() => {
                  onChange(z.id);
                  setOpen(false);
                }}
              >
                <Check className={cn("size-4", z.id === value ? "opacity-100" : "opacity-0")} />
                <span className="flex-1 truncate">{z.id.replaceAll("_", " ")}</span>
                <span className="tabular-nums text-muted-foreground text-xs">{z.offset}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function ProfileView() {
  const me = useMe();
  const qc = useQueryClient();
  const user = me.data?.user;
  const [name, setName] = useState("");
  const [tz, setTz] = useState("");
  useEffect(() => {
    if (user) {
      setName(user.name);
      setTz(user.timezone);
    }
  }, [user]);
  const save = useMutation({
    mutationFn: (json: { name?: string; timezone?: string }) => call(client.api.me.$patch({ json })),
    onSuccess: (_d, v) => {
      toast.success("Profile saved");
      // A new timezone moves "today" for every module.
      if (v.timezone) qc.invalidateQueries();
      else qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e) => toast.error(e.message),
  });
  if (!user)
    return (
      <div className="grid gap-5">
        <SettingsHeader title="Profile" description="How you appear to the people you share a workspace with." />
        <SettingsCard rows={3} avatar />
      </div>
    );
  const changes = {
    ...(name.trim() !== user.name ? { name: name.trim() } : {}),
    ...(tz !== user.timezone ? { timezone: tz } : {}),
  };
  const dirty = Object.keys(changes).length > 0;
  return (
    <form
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && name.trim()) save.mutate(changes);
      }}
    >
      <SettingsHeader title="Profile" description="How you appear to the people you share a workspace with." />
      <Section
        title="Your details"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!dirty}
              onClick={() => {
                setName(user.name);
                setTz(user.timezone);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!dirty || !name.trim() || save.isPending}>
              Save changes
            </Button>
          </>
        }
      >
        <div className="grid gap-5 px-5 py-4">
          <PicturePicker
            preview={<PersonAvatar name={name || user.name} image={user.image} className="size-16 text-lg" />}
            hasPicture={Boolean(user.image)}
            url="/api/me/avatar"
            onRemove={() => removePicture("/api/me/avatar")}
            hint={
              user.image
                ? "People you share a workspace with see this photo."
                : "Add a photo so people in your shared workspaces know it's you. Until then they see your initials."
            }
          />
          <div className="grid gap-1.5">
            <label htmlFor="pf-name" className="font-medium text-sm">
              Full name
            </label>
            <Input
              id="pf-name"
              placeholder="Your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              required
            />
          </div>
          <div className="grid gap-1.5">
            <span className="font-medium text-sm">Email</span>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm">{user.email}</p>
              {user.emailVerified ? (
                <Badge variant="outline" className="text-[var(--ok)]">
                  Verified
                </Badge>
              ) : (
                <Badge variant="outline">Not verified</Badge>
              )}
            </div>
            <p className="text-muted-foreground text-xs">
              You sign in with this email.
              {!user.emailVerified && " Verify it to invite people or join shared workspaces."}
            </p>
            {!user.emailVerified && (
              <div>
                <VerifyEmailButton email={user.email} callbackURL="/settings/profile" />
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <label htmlFor="pf-tz" className="font-medium text-sm">
              Timezone
            </label>
            <TimeZonePicker value={tz} onChange={setTz} />
            <p className="text-muted-foreground text-xs">Your day, streaks and reminders follow midnight here.</p>
          </div>
        </div>
      </Section>
    </form>
  );
}
