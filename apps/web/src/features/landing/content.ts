// Copy shared by the server markup and the browser script of the landing page.
import type { GawiIconName } from "@/components/brand/gawi-icon";

// Quick log demo: what Gawi's parser returns for each line (checked against parseQuickLog).
export const EXAMPLES: { line: string; kind: string; ic: GawiIconName; fields: [string, string][] }[] = [
  {
    line: "jollibee 189 gcash",
    kind: "Expense",
    ic: "cash",
    fields: [
      ["Amount", "₱189.00"],
      ["Payee", "Jollibee"],
      ["Category", "Dining out"],
      ["Paid with", "GCash"],
    ],
  },
  {
    line: "sweldo 32500",
    kind: "Income",
    ic: "cash",
    fields: [
      ["Amount", "₱32,500.00"],
      ["From", "Sweldo"],
      ["Day", "Today"],
      ["Into", "Pick an account"],
    ],
  },
  {
    line: "water 500ml",
    kind: "Tracker",
    ic: "trackers",
    fields: [
      ["Tracker", "Water"],
      ["Amount", "500 ml"],
      ["Day", "Today"],
      ["Goal", "2,500 ml a day"],
    ],
  },
  {
    line: "lunch burger mcdo",
    kind: "Food",
    ic: "food",
    fields: [
      ["Search", "burger mcdo"],
      ["Meal", "Lunch"],
      ["Servings", "1"],
      ["Day", "Today"],
    ],
  },
  {
    line: "paalala bayad meralco",
    kind: "Task",
    ic: "tasks",
    fields: [
      ["Task", "bayad meralco"],
      ["Due", "Pick a date"],
      ["Reminder", "Optional"],
      ["Saved to", "Tasks"],
    ],
  },
];

export const DEVICES = ["web", "phone", "mac"] as const;
export type Device = (typeof DEVICES)[number];
export const DEVICE_NAMES = ["Web", "Phone", "Mac app"];

export const DEVICE_INFO: Record<Device, [GawiIconName, string, string][]> = {
  web: [
    ["search", "Open it in any browser", "Nothing to install. Search everything with Command K."],
    ["money", "The full picture", "Money, Review and Progress have room to breathe on a big screen."],
    ["done", "Light and dark", "Follows your system, or pick one in Settings."],
  ],
  phone: [
    ["add", "Add it to your home screen", "Opens like an app, with a bottom bar and a big + for Quick log."],
    ["reminders", "Reminders as notifications", "Tasks and bills nudge you on your phone."],
    ["trackers", "Thumb-sized logging", "+250 ml, +15 min and mood in one tap."],
  ],
  mac: [
    ["reminders", "Notifications even when closed", "Reminders arrive as Mac notifications with the window shut."],
    ["add", "Quick log from anywhere", "Press Control, Option and Space in any app."],
    ["today", "Ready when you are", "Opens at login and stays out of the way."],
  ],
};

export const DEVICE_NOTE: Record<Device, string> = {
  web: "Works on Chrome, Safari, Edge and Firefox.",
  phone: "Native iPhone and Android apps are planned. Today it runs from your home screen.",
  mac: "The Mac app is in early access. Windows is planned.",
};
