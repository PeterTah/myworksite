import Link from 'next/link';
import KBShell from '@/components/kb-shell';
import { getTagCounts } from '@/lib/notes';

export const metadata = { title: 'Tags' };

export default async function TagsPage() {
  const tags = await getTagCounts();
  const max = Math.max(1, ...tags.map((t) => t.count));

  return (
    <KBShell showToc={false}>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Tags</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {tags.length} tag{tags.length !== 1 ? 's' : ''}. Bigger means more notes. Combine tags with other filters in{' '}
            <Link href="/views" className="text-blue-600 hover:underline dark:text-blue-400">Views</Link>.
          </p>
        </div>
        {tags.length ? (
          <ul className="flex flex-wrap gap-2">
            {tags.map(({ tag, count }) => (
              <li key={tag}>
                <Link
                  href={`/tags/${encodeURIComponent(tag)}`}
                  style={{ fontSize: `${0.85 + (count / max) * 0.6}rem` }}
                  className="inline-flex items-baseline gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 hover:border-blue-400 hover:text-blue-600 dark:border-gray-700 dark:bg-gray-900"
                >
                  #{tag} <span className="text-xs tabular-nums text-gray-400">{count}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-gray-500">No tags yet. Add tags when editing a note.</p>
        )}
      </div>
    </KBShell>
  );
}
