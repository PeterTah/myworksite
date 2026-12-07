import Link from 'next/link';
import { categoryHref, subcategoryHref } from '@/lib/category-url';

/** Home › Category › Sub-category › Current page */
export default function Breadcrumb({ category, subcategory, current, currentHref }: { category?: string; subcategory?: string; current: string; currentHref?: string }) {
  const crumbs: { label: string; href?: string }[] = [{ label: 'Home', href: '/' }];
  if (category) crumbs.push({ label: category, href: categoryHref(category) });
  if (category && subcategory) crumbs.push({ label: subcategory, href: subcategoryHref(category, subcategory) });
  crumbs.push({ label: current, href: currentHref });

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={i} className={`flex min-w-0 items-center gap-1.5 ${last ? 'max-w-[40ch]' : ''}`}>
              {i > 0 && <span aria-hidden className="text-gray-300 dark:text-gray-600">›</span>}
              {c.href ? (
                <Link href={c.href} className="truncate hover:text-blue-600 hover:underline">{c.label}</Link>
              ) : (
                <span aria-current="page" className="truncate font-medium text-gray-800 dark:text-gray-200">{c.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
