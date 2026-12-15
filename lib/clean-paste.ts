// Cleans HTML pasted from Word and similar sources before the editor parses it
export function cleanPastedHtml(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const body = doc.body;

  // Remove Word-only elements (metadata, XML islands, empty <o:p> markers).
  // Word puts Mso* classes and mso- styles on real paragraphs, so those are stripped, not removed.
  body.querySelectorAll('meta, link, style, xml, o\\:p').forEach(el => el.remove());

  // Word desktop writes lists as paragraphs styled "mso-list:l1 level2 lfo1" with the bullet
  // or number as text. Rebuild real lists before the mso- styles are stripped below.
  convertWordLists(doc);

  // Convert Word headings, titles and subtitles to proper headings
  body.querySelectorAll('[class*="Heading"], [class*="heading"], .MsoTitle, .MsoSubtitle').forEach(el => {
    const className = el.className.toLowerCase();
    let newTag = el.tagName;
    if (className.includes('heading1') || className === 'msotitle') newTag = 'H1';
    else if (className.includes('heading2') || className === 'msosubtitle') newTag = 'H2';
    else if (className.includes('heading3')) newTag = 'H3';

    if (newTag !== el.tagName) {
      const newEl = doc.createElement(newTag);
      newEl.innerHTML = el.innerHTML;
      Array.from(el.attributes).forEach(attr => {
        if (attr.name !== 'class' && attr.name !== 'style') {
          newEl.setAttribute(attr.name, attr.value);
        }
      });
      el.replaceWith(newEl);
    }
  });

  // Remove empty paragraphs
  body.querySelectorAll('p').forEach(el => {
    if (!el.textContent?.trim() && !el.querySelector('img')) {
      el.remove();
    }
  });

  // Turn bold, italic and underline set through styles into tags the editor knows
  body.querySelectorAll('span[style], font[style]').forEach(el => {
    const style = (el.getAttribute('style') || '').toLowerCase();
    const wraps: string[] = [];
    if (/font-weight:\s*(bold|[6-9]00)/.test(style)) wraps.push('strong');
    if (/font-style:\s*italic/.test(style)) wraps.push('em');
    if (/text-decoration[^:;]*:[^;]*underline/.test(style)) wraps.push('u');
    for (const tag of wraps) {
      const wrap = doc.createElement(tag);
      while (el.firstChild) wrap.appendChild(el.firstChild);
      el.appendChild(wrap);
    }
  });

  // Keep alignment only: the editor has no font size or colour, and Word's other styles are layout
  body.querySelectorAll('[style]').forEach(el => {
    const align = (el.getAttribute('style') || '')
      .split(';')
      .find(s => s.split(':')[0]?.trim().toLowerCase() === 'text-align');
    if (align) el.setAttribute('style', align.trim());
    else el.removeAttribute('style');
  });

  // Remove class attributes except for code blocks
  body.querySelectorAll('[class]').forEach(el => {
    const tag = el.tagName.toLowerCase();
    if (tag !== 'code' && tag !== 'pre') {
      el.removeAttribute('class');
    }
  });

  return body.innerHTML;
}

const MSO_LIST = /mso-list:\s*l(\d+)\s+level(\d+)/i;
const IGNORE = /mso-list:\s*ignore/i;

function convertWordLists(doc: Document) {
  const items = Array.from(doc.body.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6, div'))
    .filter(el => MSO_LIST.test(el.getAttribute('style') || ''));

  let root: HTMLElement | null = null; // outermost list of the current run
  let stack: HTMLElement[] = [];       // open lists, outermost first
  let listId = '';

  for (const el of items) {
    const [, id, levelText] = (el.getAttribute('style') || '').match(MSO_LIST)!;
    const level = Math.max(1, Number(levelText));

    // The bullet or number Word typed out, e.g. "·", "o", "1.", "a)", "iv."
    const markerEl = Array.from(el.querySelectorAll<HTMLElement>('[style]'))
      .find(s => IGNORE.test(s.getAttribute('style') || ''));
    const marker = (markerEl?.textContent || '').replace(/ /g, ' ').trim();
    const ordered = /^\(?[0-9a-z]{1,5}[.)]$/i.test(marker);
    markerEl?.remove();

    // A run of list paragraphs ends at anything else, or when Word starts another list
    const continues = root && el.previousElementSibling === root && id === listId;
    if (!continues) {
      root = null;
      stack = [];
      listId = id;
    }

    while (stack.length > level) stack.pop();
    while (stack.length < level) {
      const list = doc.createElement(ordered ? 'ol' : 'ul');
      const parent = stack[stack.length - 1];
      if (!parent) {
        el.before(list);
        root = list;
      } else {
        let li = parent.lastElementChild as HTMLElement | null;
        if (!li) {
          li = doc.createElement('li');
          parent.appendChild(li);
        }
        li.appendChild(list);
      }
      stack.push(list);
    }

    const li = doc.createElement('li');
    const p = doc.createElement('p');
    while (el.firstChild) p.appendChild(el.firstChild);
    // Drop the spacing Word leaves after the marker
    const first = p.firstChild;
    if (first?.nodeType === Node.TEXT_NODE) first.textContent = first.textContent!.replace(/^[\s ]+/, '');
    li.appendChild(p);
    stack[stack.length - 1].appendChild(li);
    el.remove();
  }
}
