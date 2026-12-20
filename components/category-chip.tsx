import { categoryColor } from '@/lib/category-color';

/** Small tinted label with the category's dot */
export function CategoryChip({ name }: { name: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-300">
      <span className="h-2 w-2 rounded-full" style={{ background: categoryColor(name) }} />
      {name}
    </span>
  );
}
