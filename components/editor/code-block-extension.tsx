'use client';

import { useState, type CSSProperties } from 'react';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { CODE_LANGUAGES, canonicalLanguage, lowlight } from '@/lib/code-languages';
import { useCodePrefs } from '@/lib/code-block-prefs';
import { blockClass, CodeBlockBar, CollapsedBar, gutterWidth, useFullscreen } from '@/components/code-block/chrome';

/** Line-number markers at the start of every line in every code block (shown only when line numbers are on) */
function lineNumberDecorations(doc: PMNode, type: string): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== type) return true;
    const start = pos + 1;
    const text = node.textContent;
    let line = 1;
    const add = (at: number, n: number) => {
      decos.push(
        Decoration.widget(
          at,
          () => {
            const el = document.createElement('span');
            el.className = 'cb-ln';
            el.setAttribute('data-n', String(n));
            el.contentEditable = 'false';
            return el;
          },
          { side: -1, ignoreSelection: true, key: `ln-${n}` },
        ),
      );
    };
    add(start, line);
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\n') add(start + i + 1, ++line);
    }
    return false;
  });
  return DecorationSet.create(doc, decos);
}

function CodeBlockView({ node, updateAttributes }: NodeViewProps) {
  const prefs = useCodePrefs();
  const [collapsed, setCollapsed] = useState(false);
  const [fullscreen, toggleFullscreen] = useFullscreen();
  const text = node.textContent;
  const lineCount = text.split('\n').length;
  const lang = canonicalLanguage(node.attrs.language as string | null);
  const known = CODE_LANGUAGES.some((l) => l.value === lang);

  return (
    <NodeViewWrapper className={`${blockClass(prefs, collapsed, fullscreen)} not-prose`} style={{ '--cb-gutter': gutterWidth(lineCount) } as CSSProperties}>
      <CodeBlockBar
        language={
          <select
            className="cb-lang-select"
            value={lang}
            onChange={(e) => updateAttributes({ language: e.target.value || null })}
            title="Code language"
            aria-label="Code language"
          >
            {!known && <option value={lang}>{lang}</option>}
            {CODE_LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        }
        lineCount={lineCount}
        getText={() => node.textContent}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        fullscreen={fullscreen}
        onToggleFullscreen={toggleFullscreen}
      />
      {collapsed && !fullscreen && <CollapsedBar lineCount={lineCount} onExpand={() => setCollapsed(false)} />}
      {/* Kept mounted while collapsed (just hidden) so the editor keeps its content */}
      <pre className="cb-pre" spellCheck={false}>
        <NodeViewContent<'code'> as="code" className={`cb-code hljs${lang ? ` language-${lang}` : ''}`} />
      </pre>
    </NodeViewWrapper>
  );
}

/** The editor's code block: lowlight highlighting plus the shared code block bar */
export const CodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },
  addProseMirrorPlugins() {
    const type = this.name;
    const key = new PluginKey('codeBlockLineNumbers');
    return [
      ...(this.parent?.() ?? []),
      new Plugin({
        key,
        state: {
          init: (_, { doc }) => lineNumberDecorations(doc, type),
          apply: (tr, old) => (tr.docChanged ? lineNumberDecorations(tr.doc, type) : old),
        },
        props: {
          decorations(state) {
            return key.getState(state);
          },
        },
      }),
    ];
  },
}).configure({ lowlight, enableTabIndentation: true, tabSize: 2 });
