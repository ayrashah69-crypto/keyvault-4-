import { SiteLayout, PageHeader } from "./Layout";

export function LegalPage({ title, sections }: { title: string; sections: { h: string; p: string }[] }) {
  return (
    <SiteLayout>
      <PageHeader title={title} subtitle="Draft text — please have it reviewed before going live." />
      <article className="mx-auto max-w-3xl space-y-8 px-4 py-12">
        {sections.map((s) => (
          <section key={s.h}>
            <h2 className="text-xl font-semibold">{s.h}</h2>
            <p className="mt-2 leading-relaxed text-muted-foreground">{s.p}</p>
          </section>
        ))}
      </article>
    </SiteLayout>
  );
}
