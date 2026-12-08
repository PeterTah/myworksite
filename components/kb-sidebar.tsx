'use client';

import { useEffect, useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { CategoryNode } from '@/lib/categories';
import { categoryHref, subcategoryHref } from '@/lib/category-url';
import { createCategoryAction, createSubcategoryAction, deleteCategoryAction, moveCategoryToSectionAction, moveNoteAction } from '@/app/actions';
import { NOTE_DRAG_TYPE, type DraggedNote } from '@/lib/note-drag';
import dynamic from 'next/dynamic';
import AddIdeaButton, { PlusIcon } from '@/components/add-idea-button';
import QuickLinks from '@/components/quick-links';
import MeetingsMenu from '@/components/meetings-menu';
import type { MeetingsMenu as MeetingsMenuData } from '@/lib/meetings';
import SrsMenu from '@/components/srs-menu';
import type { SrMenu as SrMenuData } from '@/lib/srs';

// Second sidebar section. It reads persisted browser state, so it renders on the client only.
const LocalFoldersSection = dynamic(() => import('@/components/folder-mapping/LocalFoldersSection'), { ssr: false });

interface KBSidebarProps {
  tree: CategoryNode[];
  /** Sidebar sections in order (e.g. Work, EXTRAS) */
  sections?: string[];
  /** Note expanded on a category page (?note=), highlighted like the current page */
  activeNote?: string;
  /** Latest meetings for the Meetings menu */
  meetings?: MeetingsMenuData;
  /** Due follow-ups for the Service Requests menu */
  srs?: SrMenuData;
}

/** Holds a SECTION_KEY entry for each folded sidebar section */
const STORAGE_KEY = 'kb-sidebar-collapsed';
/** Categories the user opened; everything else starts collapsed */
const EXPANDED_KEY = 'kb-sidebar-expanded';
/** "1" when empty categories and sub-categories are shown */
const SHOW_EMPTY_KEY = 'kb-sidebar-show-empty';
/** The Meetings menu folds like a section, under its own key */
const MEETINGS_SECTION = '__meetings_menu__';
const MEETINGS_KEY = 'meetings-menu';
const SRS_SECTION = '__srs_menu__';
const SRS_KEY = 'srs-menu';
const CHANGE_EVENT = 'kb-sidebar-change';
const SECTION_KEY = '__kb_section__';
const NEW_CATEGORY = '\u0000new:';

// Sidebar state lives in localStorage; this small store lets React read it without a hydration mismatch.
function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

function read(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore unavailable storage
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const readStorage = () => read(STORAGE_KEY, '[]');
const readExpanded = () => read(EXPANDED_KEY, '[]');
const readShowEmpty = () => read(SHOW_EMPTY_KEY, '0');
const writeStorage = (keys: Set<string>) => write(STORAGE_KEY, JSON.stringify([...keys]));
const writeExpanded = (keys: Set<string>) => write(EXPANDED_KEY, JSON.stringify([...keys]));

// Parsed sets are cached by their stored string so they keep identity between renders
const setCache = new Map<string, Set<string>>();
function parseSet(raw: string): Set<string> {
  let set = setCache.get(raw);
  if (!set) {
    try {
      set = new Set<string>(JSON.parse(raw));
    } catch {
      set = new Set<string>();
    }
    setCache.set(raw, set);
  }
  return set;
}

const NO_SRS: SrMenuData = { due: [], dueCount: 0, active: 0, total: 0, today: '' };

export default function KBSidebar({ tree, sections = ['Work'], activeNote, meetings = { recent: [], total: 0 }, srs = NO_SRS }: KBSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const decodedPath = decodeURIComponent(pathname);
  const activeSlug = activeNote ?? (pathname.startsWith('/kb/') ? decodedPath.slice(4) : null);

  // "You are here": the category and sub-category holding the current page or note
  const here = findHere(tree, decodedPath, activeSlug);

  const collapsed = parseSet(useSyncExternalStore(subscribe, readStorage, () => '[]'));
  const expanded = parseSet(useSyncExternalStore(subscribe, readExpanded, () => '[]'));
  const showEmpty = useSyncExternalStore(subscribe, readShowEmpty, () => '0') === '1';

  // Note currently being dragged from a card; every category opens so sub-categories are reachable
  const [dragging, setDragging] = useState<DraggedNote | null>(null);
  const [moveStatus, setMoveStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const onStart = (e: DragEvent) => {
      const raw = e.dataTransfer?.getData(NOTE_DRAG_TYPE);
      if (raw) setDragging(JSON.parse(raw));
    };
    const onEnd = () => setDragging(null);
    window.addEventListener('dragstart', onStart);
    window.addEventListener('dragend', onEnd);
    window.addEventListener('drop', onEnd);
    return () => {
      window.removeEventListener('dragstart', onStart);
      window.removeEventListener('dragend', onEnd);
      window.removeEventListener('drop', onEnd);
    };
  }, []);

  useEffect(() => {
    if (!moveStatus) return;
    const timer = setTimeout(() => setMoveStatus(null), 4000);
    return () => clearTimeout(timer);
  }, [moveStatus]);

  const dropNote = async (note: DraggedNote, category: string, subcategory?: string) => {
    const where = subcategory ? `${category} / ${subcategory}` : category;
    const result = await moveNoteAction(note.slug, category, subcategory);
    setMoveStatus(result.success
      ? { ok: true, text: `Moved "${note.title}" to ${where}` }
      : { ok: false, text: result.error || 'Failed to move note' });
    if (result.success) router.refresh();
  };

  // Categories start collapsed; the one you're in is always open
  const isOpen = (key: string) => !!dragging || expanded.has(key) || here?.cat === key;
  const toggle = (key: string) => {
    const next = new Set(expanded);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    writeExpanded(next);
  };
  // The first section keeps the original storage key, so its folded state carries over
  const sectionKey = (name: string) =>
    name === MEETINGS_SECTION ? MEETINGS_KEY : name === SRS_SECTION ? SRS_KEY : name === sections[0] ? SECTION_KEY : `${SECTION_KEY}:${name}`;
  const toggleSection = (name: string) => {
    const next = new Set(collapsed);
    const key = sectionKey(name);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    writeStorage(next);
  };

  // Which inline "new ..." form is showing: NEW_CATEGORY + section for a new category, or a category name for a new sub-category
  const [creating, setCreating] = useState<string | null>(null);

  // Empty categories and sub-categories are hidden unless asked for (or needed: dragging, creating, current page)
  const showAll = showEmpty || !!dragging;
  const emptyCount =
    tree.filter(c => c.count === 0).length + tree.reduce((n, c) => n + c.subcategories.filter(sub => sub.notes.length === 0).length, 0);

  const moveToSection = async (category: string, section: string) => {
    const result = await moveCategoryToSectionAction(category, section);
    setMoveStatus(result.success ? { ok: true, text: `Moved ${category} to ${section}` } : { ok: false, text: result.error || 'Failed to move category' });
    if (result.success) router.refresh();
  };

  const renderSection = (section: string, index: number) => {
    const cats = tree.filter(c => c.section === section);
    const visibleCats = cats.filter(c => showAll || c.count > 0 || c.name === here?.cat || creating === c.name);
    const keys = cats.map(c => c.name);
    const allCollapsed = !keys.some(k => expanded.has(k));
    const sectionOpen = !collapsed.has(sectionKey(section)) || !!dragging;
    const others = sections.filter(x => x !== section);

    return (
      <nav key={section} aria-label={section} className={index > 0 ? 'mt-6' : ''}>
        <div className="group flex items-center justify-between gap-2 mb-4">
          <button
            type="button"
            onClick={() => toggleSection(section)}
            aria-expanded={sectionOpen}
            className="flex items-center gap-1.5 min-w-0 text-left"
          >
            <svg
              className={`w-3 h-3 shrink-0 text-gray-400 transition-transform ${sectionOpen ? 'rotate-90' : ''}`}
              fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6" />
            </svg>
            <h2 className="font-bold text-lg whitespace-nowrap truncate">{section}</h2>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            {sectionOpen && cats.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const next = new Set(expanded);
                  keys.forEach(k => (allCollapsed ? next.add(k) : next.delete(k)));
                  writeExpanded(next);
                }}
                title={allCollapsed ? 'Expand all' : 'Collapse all'}
                aria-label={allCollapsed ? `Expand all in ${section}` : `Collapse all in ${section}`}
                className="hidden group-hover:block group-focus-within:block p-1 rounded text-gray-500 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                  <path d={allCollapsed ? 'm7 15 5 5 5-5M7 9l5-5 5 5' : 'm7 20 5-5 5 5M7 4l5 5 5-5'} />
                </svg>
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreating(NEW_CATEGORY + section)}
              title={`New category in ${section}`}
              aria-label={`New category in ${section}`}
              className="p-1 rounded text-gray-500 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <PlusIcon />
            </button>
          </div>
        </div>

        {sectionOpen && (
          <>
            {index === 0 && dragging && (
              <p className="mb-2 px-2 py-1.5 rounded text-xs bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                Drop on a category or sub-category to move it
              </p>
            )}
            {index === 0 && !dragging && moveStatus && (
              <p
                role="status"
                className={`mb-2 px-2 py-1.5 rounded text-xs ${moveStatus.ok
                  ? 'bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300'
                  : 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300'}`}
              >
                {moveStatus.text}
              </p>
            )}

            {creating === NEW_CATEGORY + section && (
              <InlineCreate
                placeholder="New category name"
                onCancel={() => setCreating(null)}
                onSubmit={async (name) => {
                  const result = await createCategoryAction(name, section);
                  if (result.success && result.category) {
                    setCreating(null);
                    // Opening the new (still empty) category keeps it visible
                    router.push(categoryHref(result.category));
                  }
                  return result.error;
                }}
              />
            )}

            {visibleCats.length === 0 && creating !== NEW_CATEGORY + section && (
              <p className="px-2 py-1 text-xs text-gray-400">No categories yet. Use + to add one.</p>
            )}

            <div className="space-y-1">
              {visibleCats.map((cat) => {
                const open = isOpen(cat.name);
                const subs = cat.subcategories.filter(sub => showAll || sub.notes.length > 0 || (here?.cat === cat.name && here.sub === sub.name));
                return (
                  <div key={cat.name}>
                    <Row
                      level={0}
                      drop={{ dragging, onDrop: (note) => dropNote(note, cat.name), isCurrent: (n) => !n.subcategory && same(n.category, cat.name) }}
                      open={open}
                      onToggle={() => toggle(cat.name)}
                      label={cat.name}
                      href={categoryHref(cat.name)}
                      active={here?.cat === cat.name && !here.sub}
                      within={here?.cat === cat.name && !!here.sub}
                      count={cat.count}
                      actions={
                        <>
                          <button
                            type="button"
                            onClick={() => setCreating(cat.name)}
                            title={`New sub-category in ${cat.name}`}
                            aria-label={`New sub-category in ${cat.name}`}
                            className="p-1 rounded text-gray-400 hover:text-blue-600 hover:bg-gray-200 dark:hover:bg-gray-700"
                          >
                            <PlusIcon />
                          </button>
                          {others.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const to = others.length === 1 ? others[0] : prompt(`Move ${cat.name} to which section? (${others.join(', ')})`, others[0]);
                                if (to) void moveToSection(cat.name, to);
                              }}
                              title={others.length === 1 ? `Move to ${others[0]}` : 'Move to another section'}
                              aria-label={others.length === 1 ? `Move ${cat.name} to ${others[0]}` : `Move ${cat.name} to another section`}
                              className="p-1 rounded text-gray-400 hover:text-blue-600 hover:bg-gray-200 dark:hover:bg-gray-700"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
                                <path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />
                              </svg>
                            </button>
                          )}
                          {cat.count === 0 && cat.subcategories.length === 0 && (
                            <DeleteEmptyButton label={cat.name} onDelete={() => deleteCategoryAction(cat.name)} />
                          )}
                        </>
                      }
                    />

                    {/* Nothing to show for a category whose notes all sit directly under it */}
                    {open && (subs.length > 0 || creating === cat.name || cat.count === 0) && (
                      <div className="mt-0.5 mb-2 ml-3 pl-2 border-l border-gray-200 dark:border-gray-700 space-y-0.5">
                        {creating === cat.name && (
                          <InlineCreate
                            placeholder="New sub-category name"
                            onCancel={() => setCreating(null)}
                            onSubmit={async (name) => {
                              const result = await createSubcategoryAction(cat.name, name);
                              if ('category' in result) {
                                setCreating(null);
                                router.push(subcategoryHref(result.category, result.subcategory));
                                return undefined;
                              }
                              return result.error;
                            }}
                          />
                        )}

                        {subs.map((sub) => (
                          <Row
                            key={sub.name}
                            level={1}
                            drop={{
                              dragging,
                              onDrop: (note) => dropNote(note, cat.name, sub.name),
                              isCurrent: (n) => same(n.category, cat.name) && same(n.subcategory ?? '', sub.name),
                            }}
                            label={sub.name}
                            href={subcategoryHref(cat.name, sub.name)}
                            active={here?.cat === cat.name && here.sub === sub.name}
                            count={sub.notes.length}
                            actions={
                              <>
                                <AddIdeaButton variant="icon" category={cat.name} subcategory={sub.name} />
                                {sub.notes.length === 0 && (
                                  <DeleteEmptyButton
                                    label={sub.name}
                                    onDelete={() => deleteCategoryAction(cat.name, sub.name)}
                                    leaveIfActive={decodedPath === `/category/${cat.name}/${sub.name}`}
                                  />
                                )}
                              </>
                            }
                          />
                        ))}

                        {cat.count === 0 && cat.subcategories.length === 0 && creating !== cat.name && (
                          <p className="px-2 py-1 text-xs text-gray-400">Empty. Use + to add a sub-category.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </nav>
    );
  };

  return (
    <div>
      <QuickLinks />
      <SrsMenu data={srs} open={!collapsed.has(SRS_KEY)} onToggle={() => toggleSection(SRS_SECTION)} />
      <MeetingsMenu data={meetings} open={!collapsed.has(MEETINGS_KEY)} onToggle={() => toggleSection(MEETINGS_SECTION)} />
      {sections.map(renderSection)}
      {emptyCount > 0 && !dragging && (
        <button
          type="button"
          onClick={() => write(SHOW_EMPTY_KEY, showEmpty ? '0' : '1')}
          className="mt-2 px-2 text-xs text-gray-400 hover:text-blue-600"
        >
          {showEmpty ? 'Hide empty categories' : `Show ${emptyCount} empty`}
        </button>
      )}
      <LocalFoldersSection />
    </div>
  );
}

function findHere(tree: CategoryNode[], decodedPath: string, activeSlug: string | null): { cat: string; sub: string | null } | null {
  for (const cat of tree) {
    if (decodedPath === `/category/${cat.name}`) return { cat: cat.name, sub: null };
    const subByPath = cat.subcategories.find(sub => decodedPath === `/category/${cat.name}/${sub.name}`);
    if (subByPath) return { cat: cat.name, sub: subByPath.name };
    if (cat.notes.some(n => n.slug === activeSlug)) return { cat: cat.name, sub: null };
    const subByNote = cat.subcategories.find(sub => sub.notes.some(n => n.slug === activeSlug));
    if (subByNote) return { cat: cat.name, sub: subByNote.name };
  }
  return null;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function Row({ level, open, onToggle, label, count, href, active, within, actions, drop }: {
  level: 0 | 1;
  drop?: {
    dragging: DraggedNote | null;
    onDrop: (note: DraggedNote) => void;
    /** True if the note already lives here (dropping would do nothing) */
    isCurrent: (note: DraggedNote) => boolean;
  };
  open?: boolean;
  onToggle?: () => void;
  label: string;
  count: number;
  href?: string;
  active?: boolean;
  /** The current page is inside this category (in one of its sub-categories) */
  within?: boolean;
  actions: React.ReactNode;
}) {
  const labelClass = level === 0
    ? `text-xs font-semibold uppercase tracking-wide ${active || within ? 'text-blue-700 dark:text-blue-300' : 'text-gray-500 dark:text-gray-400'}`
    : `text-sm font-medium ${active ? 'text-blue-700 dark:text-blue-300' : 'text-gray-700 dark:text-gray-300'}`;

  const [over, setOver] = useState(false);
  const canDrop = !!drop?.dragging && !drop.isCurrent(drop.dragging);

  return (
    <div
      onDragOver={(e) => {
        if (!canDrop || !e.dataTransfer.types.includes(NOTE_DRAG_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const raw = e.dataTransfer.getData(NOTE_DRAG_TYPE);
        if (!canDrop || !raw) return;
        e.preventDefault();
        drop!.onDrop(JSON.parse(raw));
      }}
      className={`group flex items-center gap-0.5 rounded pr-1 transition-colors ${
        over
          ? 'bg-blue-100 ring-2 ring-blue-500 dark:bg-blue-900'
          : canDrop
            ? 'outline-1 outline-dashed outline-blue-300 dark:outline-blue-700'
            : active ? 'bg-blue-100 dark:bg-blue-950 shadow-[inset_3px_0_0_#2563eb]' : 'hover:bg-gray-100 dark:hover:bg-gray-800'
      }`}
    >
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${label}`}
          className={`flex items-center gap-1.5 py-1.5 pl-2 ${href ? 'pr-0.5' : 'flex-1 min-w-0 text-left'}`}
        >
          <svg
            className={`w-3 h-3 shrink-0 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}
            fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m9 18 6-6-6-6" />
          </svg>
          {!href && <span className={`truncate ${labelClass}`}>{label}</span>}
        </button>
      ) : (
        <span className="w-2 shrink-0" aria-hidden />
      )}
      {href && (
        <Link href={href} aria-current={active ? 'page' : undefined} className={`flex-1 min-w-0 truncate py-1.5 hover:text-blue-600 ${labelClass}`}>
          {label}
        </Link>
      )}
      {/* Actions show on hover/focus; the count shows otherwise */}
      <span className="text-xs text-gray-400 tabular-nums group-hover:hidden group-focus-within:hidden">{count}</span>
      <span className="hidden group-hover:flex group-focus-within:flex items-center">{actions}</span>
    </div>
  );
}

function InlineCreate({ placeholder, onSubmit, onCancel }: {
  placeholder: string;
  onSubmit: (name: string) => Promise<string | undefined>;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <form
      className="my-1"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const err = await onSubmit(name);
          setError(err ?? null);
        });
      }}
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}
        placeholder={placeholder}
        disabled={isPending}
        maxLength={60}
        aria-label={placeholder}
        className="w-full text-sm px-2 py-1 rounded border border-blue-400 bg-white dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      <div className="flex items-center gap-2 mt-1 text-xs">
        <button type="submit" disabled={isPending || !name.trim()} className="text-blue-600 font-medium disabled:opacity-40">
          {isPending ? 'Adding…' : 'Add'}
        </button>
        <button type="button" onClick={onCancel} className="text-gray-500 hover:text-gray-800 dark:hover:text-gray-200">
          Cancel
        </button>
        {error && <span className="text-red-600 dark:text-red-400 truncate" title={error}>{error}</span>}
      </div>
    </form>
  );
}

function DeleteEmptyButton({ label, onDelete, leaveIfActive }: {
  label: string;
  onDelete: () => Promise<{ success: boolean; error?: string }>;
  /** True when the user is viewing the page being deleted; go home instead of refreshing into a 404 */
  leaveIfActive?: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={isPending}
      onClick={() => startTransition(async () => {
        const result = await onDelete();
        if (!result.success) return;
        if (leaveIfActive) router.push('/');
        else router.refresh();
      })}
      title={`Delete empty "${label}"`}
      aria-label={`Delete empty ${label}`}
      className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40"
    >
      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      </svg>
    </button>
  );
}
