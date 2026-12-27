// Public holidays for the calendar, from date-holidays (ISC; holiday data CC BY-SA 4.0, credited in the holiday details).
// Read-only: never stored, never counted toward the event cap, can't be moved or edited.
import Holidays from "date-holidays";

/** The country a timezone points at. Only zones that map to one country; others show no holidays. */
const TZ_COUNTRY: Record<string, string> = {
  "Asia/Manila": "PH",
  "Asia/Singapore": "SG",
  "Asia/Hong_Kong": "HK",
  "Asia/Tokyo": "JP",
  "Asia/Seoul": "KR",
  "Asia/Taipei": "TW",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Bangkok": "TH",
  "Asia/Jakarta": "ID",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Dubai": "AE",
  "Asia/Riyadh": "SA",
  "Asia/Qatar": "QA",
  "Asia/Kuwait": "KW",
  "Europe/London": "GB",
  "Australia/Sydney": "AU",
  "Australia/Melbourne": "AU",
  "Pacific/Auckland": "NZ",
  "America/Toronto": "CA",
  "America/Vancouver": "CA",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "Pacific/Honolulu": "US",
};

export const holidayCountry = (tz: string) => TZ_COUNTRY[tz] ?? null;

export type Holiday = { date: string; endDate: string | null; name: string; note: string };

const cache = new Map<string, Holidays>();
function forCountry(country: string) {
  let hd = cache.get(country);
  if (!hd) {
    hd = new Holidays(country);
    cache.set(country, hd);
  }
  return hd;
}

/** Islamic holidays move with the moon; the Philippines sets their dates by separate proclamation. */
const MOON = /eid|ramadan|sacrifice/i;

/** Holidays from..to (inclusive, YYYY-MM-DD). Philippines: regular holidays and special non-working days. */
export function holidaysBetween(country: string, from: string, to: string): Holiday[] {
  const hd = forCountry(country);
  const out: Holiday[] = [];
  const seen = new Set<string>();
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const h of hd.getHolidays(y) ?? []) {
      // "date" is the local calendar date as text ("2027-12-25 00:00:00"), safe on a UTC server.
      const date = h.date.slice(0, 10);
      if (date < from || date > to) continue;
      const ph = country === "PH";
      if (ph ? h.type !== "public" && h.type !== "optional" : h.type !== "public") continue;
      if (ph && /easter sunday/i.test(h.name)) continue; // not a holiday in the Philippines
      const key = `${date}:${h.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const kind = ph ? (h.type === "public" ? "Regular holiday" : "Special non-working day") : "Public holiday";
      out.push({
        date,
        endDate: null,
        name: h.name,
        note: MOON.test(h.name) ? `${kind}. Date not final: set by the moon and announced closer to the day.` : kind,
      });
    }
  }
  return out;
}
