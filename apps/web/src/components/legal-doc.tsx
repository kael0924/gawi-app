import type { ReactNode } from "react";

export type LegalSection = { id: string; title: string; body: ReactNode };

/** A long, plain document: title, date, a contents list beside it on wide screens, then the sections. */
export function LegalDoc({
  title,
  updated,
  intro,
  sections,
}: {
  title: string;
  updated: string;
  intro: ReactNode;
  sections: LegalSection[];
}) {
  return (
    <article className="grid gap-12 lg:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Contents" className="hidden lg:block">
        <ol className="sticky top-8 grid gap-2 text-muted-foreground text-sm">
          {sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="hover:text-foreground">
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="max-w-[68ch]">
        <h1 className="text-balance font-semibold text-[36px] leading-[1.05] tracking-[-0.04em] sm:text-[44px]">
          {title}
        </h1>
        <p className="mt-3 text-muted-foreground text-sm">Last updated {updated}</p>
        <div className="legal mt-8">{intro}</div>
        {sections.map((s) => (
          <section key={s.id} id={s.id} className="legal mt-10 scroll-mt-8">
            <h2>{s.title}</h2>
            {s.body}
          </section>
        ))}
      </div>
    </article>
  );
}
