import Link from "next/link";
import { getNoteBySlug, calculateReadingTime, getRelatedNotes } from "@/lib/notes";
import { notFound } from "next/navigation";
import ExportButton from "@/components/export-button";
import Breadcrumb from "@/components/breadcrumb";
import ReadingProgress from "@/components/reading-progress";
import NoteActions from "@/components/note-actions";
import CodeEnhancer from "@/components/code-enhancer";
import ImageZoom from "@/components/image-zoom";
import { renderNoteHtml } from "@/lib/render";
import { isServiceRequest } from "@/lib/sr-template";
import { backlinks, ensureIndex, similarCases, unlinkedMentions, getDoc } from "@/lib/search/engine";
import {
  CopyCaseUpdate,
  Highlighted,
  LinkMentionButton,
  LiveNoteBar,
  RecentTracker,
  FollowUpBadge,
  SeverityBadge,
  StatusBadge,
  TagLink,
} from "@/components/note-extras";
import { PinButton } from "@/components/pins";
import SrLogUpdate from "@/components/sr-log-update";
import { effectiveStatus, localDate, srNumber } from "@/lib/sr";

const btn =
  "inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const note = await getNoteBySlug((await params).slug);
  return { title: note?.title ?? 'Note not found' };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getNoteBySlug(slug);

  if (!article) {
    notFound();
  }

  const contentHtml = await renderNoteHtml(article);
  const readingTime = calculateReadingTime(article.content);
  const relatedNotes = await getRelatedNotes(article.slug, article.category, article.tags);

  // Links and look-alike cases come from the search index (notes only here; local files need localhost)
  await ensureIndex({ includeFs: false });
  const docId = `kb:${article.slug}`;
  const linkedFrom = backlinks(docId, false);
  const mentions = unlinkedMentions(docId, false);
  const doc = getDoc(docId);
  const isCase = isServiceRequest(article.category) || !!(article.sr || article.status);
  const today = localDate();
  const srStatus = isCase ? effectiveStatus(article) : article.status;
  const similar = doc && (doc.sig.errors.length || doc.sig.kbs.length)
    ? similarCases(doc.text, { excludeId: docId, includeFs: false, limit: 6, requireEvidence: true })
    : [];

  const escalation = article.escalation;
  const caseRows: [string, React.ReactNode][] = [
    ["SR", isCase ? srNumber(article) : article.sr],
    ["Severity", article.severity && <SeverityBadge severity={article.severity} />],
    ["Next follow-up", article.followUp && <FollowUpBadge followUp={article.followUp} today={today} />],
    ["Customer", article.customer],
    ["Product", article.product],
    ["Version", article.version],
    ["Escalation", escalation && (/^https?:\/\//i.test(escalation)
      ? <a href={escalation} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline dark:text-blue-400 break-all">{escalation}</a>
      : escalation)],
    ["Resolution", article.resolution],
  ];

  return (
    <>
      <ReadingProgress />
      <RecentTracker slug={article.slug} title={article.title} />
      <div className="space-y-10">
      {/* BACK LINK + ACTIONS */}
      <div className="flex justify-between items-center gap-4 flex-wrap">
        <Breadcrumb category={article.category} subcategory={article.subcategory} current={article.title} />
        <div className="flex items-center gap-2 flex-wrap justify-end">
          {isCase && <SrLogUpdate slug={article.slug} status={srStatus ?? 'new'} severity={article.severity} followUp={article.followUp} />}
          {isCase && <CopyCaseUpdate targetId="article-content" />}
          {isCase && (
            <Link href={`/notes/new?promote=${article.slug}`} className={btn} title="Draft a reusable runbook from this case">
              Promote to runbook
            </Link>
          )}
          <PinButton slug={article.slug} className="px-3! py-1.5! text-sm!" />
          <Link href={`/kb/${article.slug}/history`} className={btn}>History</Link>
          <ExportButton note={article} />
          <NoteActions slug={article.slug} title={article.title} redirectTo="/" />
        </div>
      </div>

      <LiveNoteBar slug={article.slug} />

      {/* TITLE */}
      <div>
        <h1 className="text-3xl md:text-4xl font-bold">{article.title}</h1>
        {article.description && <p className="text-gray-500 dark:text-gray-400 mt-3 text-lg">{article.description}</p>}
        <div className="flex items-center gap-3 mt-4 flex-wrap">
          <StatusBadge status={srStatus} />
          <span className="text-xs text-gray-400">
            {readingTime} min read
          </span>
        </div>
        {article.tags.length > 0 && (
          <div className="flex gap-2 mt-4 flex-wrap">
            {article.tags.map(tag => <TagLink key={tag} tag={tag} />)}
          </div>
        )}
      </div>

      {/* CASE DETAILS */}
      {caseRows.some(([, v]) => v) && (
        <dl className="grid gap-x-6 gap-y-2 panel p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {caseRows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className={k === "Resolution" ? "sm:col-span-2 lg:col-span-3" : ""}>
              <dt className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* CONTENT */}
      <article
        id="article-content"
        className="prose"
        dangerouslySetInnerHTML={{ __html: contentHtml }}
      />
      <CodeEnhancer key={`${article.slug}-${article.updatedAt}`} targetId="article-content" />
      <ImageZoom key={`zoom-${article.slug}-${article.updatedAt}`} targetId="article-content" />

      {/* SIMILAR CASES */}
      {similar.length > 0 && (
        <section className="border-t dark:border-gray-800 pt-8">
          <h2 className="text-2xl font-semibold mb-1">Seen before</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-4">Other notes with the same errors or KB articles.</p>
          <ul className="space-y-3">
            {similar.map(h => (
              <li key={h.id} className="rounded-lg border dark:border-gray-800 p-4">
                <Link href={h.href} className="font-semibold hover:text-blue-600">{h.title}</Link>
                <div className="mt-1 flex flex-wrap gap-2 text-xs">
                  {h.evidence.kbs.map(k => <span key={k} className="rounded bg-purple-100 px-2 py-0.5 text-purple-800 dark:bg-purple-900/60 dark:text-purple-200">KB {k}</span>)}
                  {h.evidence.lines.length > 0 && <span className="rounded bg-red-100 px-2 py-0.5 text-red-800 dark:bg-red-900/50 dark:text-red-200">{h.evidence.lines.length} matching error{h.evidence.lines.length > 1 ? "s" : ""}</span>}
                </div>
                {h.evidence.lines[0] && <p className="mt-2 font-mono text-xs text-gray-600 dark:text-gray-300 break-words">{h.evidence.lines[0].match}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* BACKLINKS + UNLINKED MENTIONS */}
      {(linkedFrom.length > 0 || mentions.length > 0) && (
        <section className="border-t dark:border-gray-800 pt-8 grid gap-8 lg:grid-cols-2">
          <div>
            <h2 className="text-xl font-semibold mb-3">Linked from <span className="text-gray-400 font-normal">{linkedFrom.length}</span></h2>
            {linkedFrom.length ? (
              <ul className="space-y-3">
                {linkedFrom.map(l => (
                  <li key={l.id}>
                    <Link href={l.href} className="font-medium hover:text-blue-600">{l.title}</Link>
                    <p className="text-sm text-gray-500 dark:text-gray-400"><Highlighted {...l.snippet} /></p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-500">No notes link here yet. Type <code>[[{article.title}]]</code> in another note.</p>
            )}
          </div>
          {mentions.length > 0 && (
            <div>
              <h2 className="text-xl font-semibold mb-3">Unlinked mentions <span className="text-gray-400 font-normal">{mentions.length}</span></h2>
              <ul className="space-y-3">
                {mentions.map(m => (
                  <li key={m.id} className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <Link href={m.href} className="font-medium hover:text-blue-600">{m.title}</Link>
                      <p className="text-sm text-gray-500 dark:text-gray-400"><Highlighted {...m.snippet} /></p>
                    </div>
                    {m.kind === "kb" && m.slug && <LinkMentionButton sourceSlug={m.slug} title={article.title} />}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* RELATED ARTICLES */}
      {relatedNotes.length > 0 && (
        <div className="border-t dark:border-gray-800 pt-8">
          <h2 className="text-2xl font-semibold mb-6">Related Articles</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {relatedNotes.map(note => (
              <Link
                key={note.slug}
                href={`/kb/${note.slug}`}
                className="block p-6 border dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition"
              >
                <h3 className="font-semibold text-lg">{note.title}</h3>
                <p className="text-sm text-gray-500 dark:text-gray-400 mt-2">{note.description}</p>
                <div className="flex gap-2 mt-3 flex-wrap">
                  <span className="text-xs text-gray-400">{note.category}</span>
                  {note.tags.slice(0, 2).map(tag => (
                    <span key={tag} className="text-xs bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 px-2 py-0.5 rounded">
                      {tag}
                    </span>
                  ))}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
      </div>
    </>
  );
}
