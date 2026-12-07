import Link from "next/link";
import KBShell from "@/components/kb-shell";
import { getAllNotesFull } from "@/lib/notes";
import { getCategoryTree } from "@/lib/categories";
import { categoryHref } from "@/lib/category-url";
import { contentToText, excerpt } from "@/lib/plain-text";
import { StatusBadge } from "@/components/note-extras";
import { QuickActions, RecentlyOpened } from "@/components/home-widgets";

function when(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return `today ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: days > 300 ? "numeric" : undefined });
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// Home: what you come back for (open cases, recent notes) rather than a list of everything
export default async function Home() {
  const notes = getAllNotesFull();
  const tree = await getCategoryTree();
  const byUpdated = [...notes].sort((a, b) => (b.updatedAt ?? b.createdAt ?? "").localeCompare(a.updatedAt ?? a.createdAt ?? ""));
  const openCases = byUpdated.filter((n) => n.status === "open" || n.status === "waiting");
  const recent = byUpdated.slice(0, 8);
  const categories = [...tree].filter((c) => c.count > 0).sort((a, b) => a.name.localeCompare(b.name));
  const linkCls = "text-sm text-blue-600 hover:underline dark:text-blue-400";

  return (
    <KBShell showToc={false}>
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="space-y-3">
          <h1 className="text-2xl font-bold">Welcome back</h1>
          <QuickActions />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Section title={`Open cases${openCases.length ? ` (${openCases.length})` : ""}`} action={<Link href="/views?view=open-cases" className={linkCls}>All cases</Link>}>
            {openCases.length ? (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {openCases.slice(0, 8).map((n) => (
                  <li key={n.slug} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <Link href={`/kb/${n.slug}`} className="block truncate font-medium hover:text-blue-600">{n.title}</Link>
                      <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                        {[n.sr && `SR ${n.sr}`, n.customer, n.product].filter(Boolean).join(" · ") || [n.category, n.subcategory].filter(Boolean).join(" / ")}
                      </p>
                    </div>
                    <StatusBadge status={n.status} />
                    <span className="hidden shrink-0 text-xs text-gray-400 sm:inline">{when(n.updatedAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                No open cases. New SR notes start as Open; set the status under <em>Case details</em> when editing a note.
              </p>
            )}
          </Section>

          <Section title="Recently opened">
            <RecentlyOpened known={notes.map((n) => n.slug)} />
          </Section>
        </div>

        <Section title="Recently edited" action={<Link href="/views?view=recent" className={linkCls}>More</Link>}>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {recent.map((n) => (
              <li key={n.slug} className="py-2.5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <Link href={`/kb/${n.slug}`} className="font-medium hover:text-blue-600">{n.title}</Link>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{[n.category, n.subcategory].filter(Boolean).join(" / ")}</span>
                  <StatusBadge status={n.status} />
                  <span className="ml-auto text-xs text-gray-400">{when(n.updatedAt ?? n.createdAt)}</span>
                </div>
                <p className="mt-0.5 line-clamp-1 text-sm text-gray-500 dark:text-gray-400">{n.description || excerpt(contentToText(n.content, n.contentType), 180)}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Categories">
          <ul className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <li key={c.name}>
                <Link
                  href={categoryHref(c.name)}
                  className="inline-flex items-baseline gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-sm hover:border-blue-400 hover:text-blue-600 dark:border-gray-700"
                >
                  {c.name} <span className="text-xs tabular-nums text-gray-400">{c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </KBShell>
  );
}
