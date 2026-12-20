import Link from "next/link";
import KBShell from "@/components/kb-shell";
import { getAllNotesFull } from "@/lib/notes";
import { getCategoryTree } from "@/lib/categories";
import { categoryHref } from "@/lib/category-url";
import { categoryColor } from "@/lib/category-color";
import { contentToText, excerpt } from "@/lib/plain-text";
import { StatusBadge } from "@/components/note-extras";
import { compareSrRows, daysBetween, followUpState, isActiveStatus, isSR, localDate, toSrRow } from "@/lib/sr";
import { Greeting, QuickActions, RecentlyOpened } from "@/components/home-widgets";
import { CategoryChip } from "@/components/category-chip";
import { PinButton, PinnedNotes } from "@/components/pins";
import OpenSrs, { type OpenSrItem } from "@/components/open-srs";
import { ToolIcon } from "@/components/quick-links";
import { ALERT_ICON, CLOCK_ICON, PENCIL_ICON, PIN_ICON, TAG_ICON, TICKET_ICON } from "@/lib/ui-icons";

/** An open SR nobody has touched for this many days needs attention */
const STALE_DAYS = 14;

const NUMBER_ONLY = /^\s*(?:SR\s*#?\s*)?\d{5,}\s*$/i;

function shortDate(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const old = Date.now() - d.getTime() > 300 * 86_400_000;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: old ? "numeric" : undefined });
}

function ago(days: number) {
  if (days <= 0) return "today";
  return days < 14 ? `${days}d ago` : `${Math.floor(days / 7)}w ago`;
}

function Panel({ title, icon, count, action, divider = true, children }: {
  title: string;
  icon: string;
  count?: number;
  action?: React.ReactNode;
  divider?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="panel flex min-w-0 flex-col">
      <div className={`flex items-center gap-2.5 px-5 ${divider ? "border-b border-gray-200 py-4 dark:border-gray-800" : "pb-3 pt-5"}`}>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-300">
          <ToolIcon d={icon} className="h-3.5 w-3.5" />
        </span>
        <h2 className="text-[17px] font-semibold leading-7">{title}</h2>
        {count !== undefined && <span className="count-pill">{count}</span>}
        <span className="ml-auto">{action}</span>
      </div>
      {children}
    </section>
  );
}

function More({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1 text-[13px] font-medium text-blue-600 hover:underline dark:text-blue-400">
      {children} <ToolIcon d="M5 12h14M13 6l6 6-6 6" className="h-3.5 w-3.5" />
    </Link>
  );
}

// Home: what you come back for (open cases, recent and pinned notes) rather than a list of everything
export default async function Home() {
  const notes = getAllNotesFull();
  const tree = await getCategoryTree();
  const byUpdated = [...notes].sort((a, b) => (b.updatedAt ?? b.createdAt ?? "").localeCompare(a.updatedAt ?? a.createdAt ?? ""));
  const now = new Date();
  const today = localDate(now);

  // SRs, most urgent first: overdue and today's follow-ups lead
  const bySlug = new Map(notes.map((n) => [n.slug, n]));
  const daysSince = (iso?: string) => (iso ? daysBetween(localDate(new Date(iso)), today) : 0);
  const srRows: OpenSrItem[] = notes.filter(isSR).map(toSrRow).sort((a, b) => compareSrRows(a, b, today)).map((r) => {
    const note = bySlug.get(r.slug)!;
    const touched = r.updatedAt ?? r.createdAt;
    const days = daysSince(touched);
    const active = isActiveStatus(r.status);
    const who = [r.customer, r.product].filter(Boolean);
    return {
      slug: r.slug,
      number: r.sr ? (/^\d/.test(r.sr) ? `SR${r.sr}` : r.sr) : "—",
      // A note titled with just its number shows its description or first words: the number has its own column
      title: NUMBER_ONLY.test(r.title) ? note.description || excerpt(contentToText(note.content, note.contentType), 90) || r.title : r.title,
      detail: [...(who.length ? who : [note.category]), touched && `updated ${shortDate(touched)}`].filter(Boolean).join(" · "),
      status: r.status,
      severity: r.severity,
      followUp: r.followUp,
      ago: touched ? ago(days) : "",
      stale: active && days >= STALE_DAYS,
      active,
    };
  });
  const open = srRows.filter((r) => r.active);
  const attention = open.filter((r) => r.stale || ["overdue", "today"].includes(followUpState(r.followUp, today))).length;
  const touchedToday = srRows.filter((r) => r.ago === "today").length;

  const recent = byUpdated.slice(0, 8);
  const categories = tree.filter((c) => c.count > 0).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const largest = categories[0]?.count ?? 1;
  const sizeClass = (count: number) => (count > 1 && count / largest > 0.8 ? "text-lg" : count > 1 && count / largest > 0.4 ? "text-base" : "text-sm");
  const suggested = byUpdated
    .filter((n) => !isSR(n) && !["daily notes", "meetings"].includes(n.category.toLowerCase()))
    .slice(0, 30)
    .map((n) => n.slug);

  const hour = now.getHours();
  const fmt = (o: Intl.DateTimeFormatOptions) => now.toLocaleDateString("en-GB", o);
  const todayShort = `${fmt({ weekday: "short" })}, ${fmt({ day: "numeric", month: "short" })}`;
  const todayLong = `${fmt({ weekday: "long" })}, ${fmt({ day: "numeric", month: "long", year: "numeric" })}`;

  return (
    <KBShell showToc={false}>
      <div className="mx-auto max-w-[1216px] space-y-6">
        <Greeting greeting={hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"} dateLabel={todayLong} today={today}>
          <Link href="/srs" className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[13px] font-medium text-blue-900 shadow-sm hover:text-blue-600 dark:bg-gray-800 dark:text-blue-100">
            <ToolIcon d={TICKET_ICON} className="h-3.5 w-3.5" /> {open.length} open SR{open.length === 1 ? "" : "s"}
          </Link>
          {attention > 0 && (
            <Link
              href="/srs"
              title={`Follow-up due, or not updated for ${STALE_DAYS} days`}
              className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-100 px-2.5 py-1 text-[13px] font-medium text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
            >
              <ToolIcon d={ALERT_ICON} className="h-3.5 w-3.5" /> {attention} need{attention === 1 ? "s" : ""} attention
            </Link>
          )}
        </Greeting>

        <QuickActions todayLabel={touchedToday ? `${todayShort} · ${touchedToday} case${touchedToday === 1 ? "" : "s"} touched` : todayShort} />

        <div className="grid gap-6 lg:grid-cols-[2.06fr_1fr]">
          <Panel title="Open SRs" icon={TICKET_ICON} count={open.length} divider={false} action={<More href="/srs">SR tracker</More>}>
            <OpenSrs rows={srRows} today={today} />
          </Panel>

          <Panel title="Categories" icon={TAG_ICON}>
            <ul className="flex flex-1 flex-wrap content-start gap-2 p-5 pt-4">
              {categories.map((c) => (
                <li key={c.name}>
                  <Link
                    href={categoryHref(c.name)}
                    className={`inline-flex items-center gap-2 rounded-full border border-gray-200 px-2.5 py-[3px] font-medium hover:border-blue-400 hover:text-blue-600 dark:border-gray-700 ${sizeClass(c.count)}`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: categoryColor(c.name) }} />
                    {c.name} <span className="font-mono text-[11px] font-normal text-gray-500 dark:text-gray-400">{c.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="border-t border-gray-200 px-5 py-2.5 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">Size reflects how many notes a category has. Click to open it.</p>
          </Panel>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[1.42fr_1fr]">
          <Panel title="Recently edited" icon={PENCIL_ICON} action={<More href="/views?view=recent">View all</More>}>
            <ul className="divide-y divide-gray-200 dark:divide-gray-800">
              {recent.map((n) => (
                <li key={n.slug} className="group px-5 py-3">
                  <div className="flex items-center gap-3">
                    <Link href={`/kb/${n.slug}`} className="min-w-0 truncate text-sm font-medium hover:text-blue-600">{n.title}</Link>
                    <StatusBadge status={n.status} />
                    <span className="ml-auto flex shrink-0 items-center gap-2">
                      <PinButton slug={n.slug} className="h-5 py-0! text-xs! md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100" />
                      <span className="font-mono text-xs text-gray-500 dark:text-gray-400">{shortDate(n.updatedAt ?? n.createdAt)}</span>
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                    <CategoryChip name={n.category} />
                    <span className="truncate">{[n.category, n.subcategory].filter(Boolean).join(" / ")}</span>
                  </div>
                  <p className="mt-1 truncate text-[13px] text-gray-500 dark:text-gray-400">{n.description || excerpt(contentToText(n.content, n.contentType), 180)}</p>
                </li>
              ))}
            </ul>
          </Panel>

          <div className="min-w-0 space-y-6">
            <Panel title="Pinned" icon={PIN_ICON}>
              <PinnedNotes notes={byUpdated.map((n) => ({ slug: n.slug, title: n.title, category: n.category, date: shortDate(n.updatedAt ?? n.createdAt) }))} suggested={suggested} />
            </Panel>
            <Panel title="Recently opened" icon={CLOCK_ICON}>
              <RecentlyOpened known={notes.map((n) => n.slug)} />
            </Panel>
          </div>
        </div>
      </div>
    </KBShell>
  );
}
