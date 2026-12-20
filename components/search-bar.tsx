'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Highlighted } from '@/components/note-extras';

interface Hit {
  id: string;
  kind: 'kb' | 'fs';
  title: string;
  href: string;
  slug?: string;
  category?: string;
  subcategory?: string;
  tags: string[];
  rootName?: string;
  rel?: string;
  snippet: { text: string; ranges: [number, number][] };
}
import { noteViewHref } from '@/lib/category-url';

export default function SearchBar() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [results, setResults] = useState<Hit[]>([]);
  const [indexing, setIndexing] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<string[]>([]);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        const response = await fetch('/api/search');
        if (response.ok) {
          const data = await response.json();
          setCategories(data.categories);
          setAllTags(data.tags);
        }
      } catch (error) {
        console.error('Error loading search data:', error);
      }
    }
    loadData();
  }, []);

  useEffect(() => {
    async function search() {
      if (!query && selectedCategory === 'all' && selectedTags.length === 0) {
        setResults([]);
        return;
      }

      try {
        const params = new URLSearchParams();
        if (query) params.append('query', query);
        if (selectedCategory !== 'all') params.append('category', selectedCategory);
        if (selectedTags.length > 0) params.append('tags', selectedTags.join(','));

        const response = await fetch(`/api/search?${params}`);
        if (response.ok) {
          const data = await response.json();
          setResults(data.results);
          setIndexing(!!data.indexing);
        }
      } catch (error) {
        console.error('Search error:', error);
      }
    }

    const debounceTimer = setTimeout(search, 300);
    return () => clearTimeout(debounceTimer);
  }, [query, selectedCategory, selectedTags]);

  const toggleTag = (tag: string) => {
    setSelectedTags(prev =>
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  // Notes open expanded in their category / sub-category view; local files in the folders workspace
  const handleNoteClick = (hit: Hit) => {
    router.push(hit.kind === 'kb' && hit.slug ? noteViewHref({ slug: hit.slug, category: hit.category ?? '', subcategory: hit.subcategory }) : hit.href);
    setIsOpen(false);
    setQuery('');
    setResults([]);
  };

  return (
    <div className={`relative ${isOpen ? 'z-50' : ''}`}>
      <svg className="pointer-events-none absolute left-3.5 top-1/2 z-[51] h-4 w-4 -translate-y-1/2 text-gray-500" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden>
        <path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" />
      </svg>
      {!query && (
        <span className="absolute right-3 top-1/2 z-[51] hidden -translate-y-1/2 gap-1 lg:flex">
          {([['Ctrl K', 'all', 'Command palette'], ['Ctrl P', 'goto', 'Jump to a note']] as const).map(([keys, detail, label]) => (
            <button key={keys} type="button" title={label} aria-label={label} className="key-hint hover:text-blue-600" onClick={() => window.dispatchEvent(new CustomEvent('kb-open-palette', { detail }))}>
              {keys}
            </button>
          ))}
        </span>
      )}
      <input
        type="text"
        placeholder="Search notes, SRs or jump to…"
        aria-label="Search notes"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        className="relative z-50 h-9 w-full rounded-xl border border-gray-200 bg-gray-50 pl-9 pr-3 text-sm placeholder:text-gray-500 dark:border-gray-700 dark:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />

      {isOpen && (query || selectedCategory !== 'all' || selectedTags.length > 0) && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-gray-800 border dark:border-gray-700 rounded-xl shadow-lg z-50 p-4 space-y-4">
          {/* Category Filter */}
          <div>
            <label className="block text-sm font-medium mb-2">Category</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full border dark:border-gray-600 rounded-lg p-2 text-sm bg-white dark:bg-gray-700"
            >
              <option value="all">All Categories</option>
              {categories.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          {/* Tag Filter */}
          {allTags.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-2">Tags</label>
              <div className="flex flex-wrap gap-2">
                {allTags.map(tag => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`px-3 py-1 rounded-full text-sm ${
                      selectedTags.includes(tag)
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Results */}
          <div>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-2 flex flex-wrap gap-x-3">
              <span>{results.length} result{results.length !== 1 ? 's' : ''}{indexing ? ' · indexing local folders…' : ''}</span>
              {query && (
                <a href={`/views?q=${encodeURIComponent(query)}&files=1`} className="text-blue-600 dark:text-blue-400 hover:underline">
                  Open all results
                </a>
              )}
            </p>
            {results.length > 0 ? (
              <div className="space-y-2 max-h-[60vh] overflow-y-auto">
                {results.map(note => (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => handleNoteClick(note)}
                    className="w-full text-left p-3 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition"
                  >
                    <div className="font-medium">{note.title}</div>
                    <div className="text-sm text-gray-500 dark:text-gray-400 line-clamp-2"><Highlighted {...note.snippet} /></div>
                    <div className="flex gap-2 mt-1 flex-wrap">
                      <span className="text-xs text-gray-400">
                        {note.kind === 'fs' ? `Local file · ${note.rootName} / ${note.rel}` : <>{note.category}{note.subcategory && ` / ${note.subcategory}`}</>}
                      </span>
                      {note.tags.map(tag => (
                        <span key={tag} className="text-xs bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 px-2 py-0.5 rounded">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500 dark:text-gray-400">No results found</p>
            )}
          </div>
        </div>
      )}

      {/* Close on outside click */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setIsOpen(false)}
        />
      )}
    </div>
  );
}
