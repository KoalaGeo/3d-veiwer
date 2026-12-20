// "What is this unit?" card: live details from the BGS vocabularies (data.bgs.ac.uk) for a layer.
// Everything is written with textContent / attributes through el(), never as HTML.
import { el } from './panels.js';
import { vocab, lexiconLinksFor, codesFromFile, searchTermFor, namesAgree } from '../data/vocab.js';

/**
 * @param {object} layer  normalised layer ({label, file, sourceId, ...})
 * @param {{onChange?: () => void}} [opts]  called after the card's content changes size
 * @returns {HTMLElement|null}  null when the layer has no vocabulary codes (non-BGS sources)
 */
export function vocabCard(layer, { onChange } = {}) {
  const links = lexiconLinksFor(layer);
  if (!links.length) return null;
  const lexLink = links.find((k) => k.kind === 'lexicon');
  const rcsLink = links.find((k) => k.kind === 'rcs');
  const box = el('section', { class: 'vocab-card', 'aria-live': 'polite', 'aria-busy': 'true' },
    el('div', { class: 'vocab-head' }, el('span', { class: 'vocab-kicker', text: 'BGS Lexicon' }), el('span', { class: 'spinner small', title: 'Looking up data.bgs.ac.uk…' })),
  );
  const done = (...kids) => {
    box.replaceChildren(...kids.flat().filter(Boolean));
    box.setAttribute('aria-busy', 'false');
    onChange?.();
  };

  Promise.allSettled([
    lexLink ? vocab.lexicon(lexLink.code, lexLink.alt) : Promise.resolve(null),
    rcsLink ? vocab.rockClass(rcsLink.code) : Promise.resolve(null),
  ]).then(async ([lexR, rcsR]) => {
    if (!box.isConnected) return; // replaced before the answer came
    let lex = lexR.status === 'fulfilled' ? lexR.value : null;
    const rcs = rcsR.status === 'fulfilled' ? rcsR.value : null;
    if (lexR.status === 'rejected' && (!rcsLink || rcsR.status === 'rejected')) {
      done(head(), el('p', { class: 'muted', text: 'Could not reach data.bgs.ac.uk. You can still open the entries directly:' }), staticLinks(links), footnote(layer));
      return;
    }
    // "alv2" can be a real code for another unit: if its name does not fit the layer, try "ALV".
    let passedOver = null;
    if (lex?.found && !lex.viaAlt && lexLink.alt && !namesAgree(layer.label, lex.label, lex.code)) {
      const altLex = await vocab.lexicon(lexLink.alt).catch(() => null);
      if (altLex?.found && namesAgree(layer.label, altLex.label, altLex.code)) { passedOver = lex; lex = altLex; }
    }
    const parts = [head()];
    if (lex?.found) {
      if (lex.viaAlt) parts.push(el('p', { class: 'muted' }, 'No entry for ', el('code', { text: lexLink.code }), '; showing ', el('code', { text: lex.code }), '.'));
      if (passedOver) parts.push(el('p', { class: 'muted' }, el('code', { text: passedOver.code }), ' is ', link(passedOver.href, passedOver.label), ', which does not match the layer name; showing ', el('code', { text: lex.code }), '.'));
      const agrees = namesAgree(layer.label, lex.label, lex.code);
      if (!agrees) parts.push(el('p', { class: 'vocab-warn', text: '⚠ This name differs from the layer’s own name. The code was inferred from the file name, so it may not be the right unit.' }));
      parts.push(lexiconBlock(lex));
      if (!agrees) parts.push(await suggestions(layer, lex.code));
    } else if (lexLink) {
      const tried = lex?.tried ?? [lexLink.code];
      parts.push(el('p', { class: 'vocab-missing' }, 'No Lexicon entry for code ', tried.flatMap((c, i) => [i ? ' or ' : '', el('code', { text: c })]), '.'));
      parts.push(await suggestions(layer));
    }
    if (rcs?.found) {
      parts.push(el('div', { class: 'vocab-rcs' }, el('span', { class: 'muted', text: 'Rock type ' }), link(rcs.href, rcs.label), ' ', el('code', { text: rcs.code }), rcs.deprecated ? el('span', { class: 'tag', text: 'deprecated' }) : null));
    } else if (rcsLink && rcs && !rcs.found) {
      parts.push(el('div', { class: 'muted' }, 'No rock-type entry for ', el('code', { text: rcsLink.code }), '.'));
    }
    parts.push(footnote(layer));
    done(parts);
  });
  return box;
}

/** Lexicon units whose name contains the layer's name, as unconfirmed suggestions. */
async function suggestions(layer, exclude = null) {
  if (!searchTermFor(layer.label)) return null;
  const { term, items } = await vocab.suggest(layer.label).catch(() => ({ term: searchTermFor(layer.label), items: [] }));
  const sug = items.filter((s) => s.code !== exclude);
  if (!sug.length) return el('div', { class: 'muted', text: `No Lexicon unit is named like “${term}”.` });
  return el('div', { class: 'vocab-suggest' },
    el('div', { class: 'muted', text: `Lexicon units named like “${term}” (suggestions, not confirmed):` }),
    el('ul', {}, sug.map((s) => el('li', {}, link(s.href, s.label), ' ', el('code', { text: s.code }), s.deprecated ? el('span', { class: 'tag', text: 'deprecated' }) : null))),
  );
}

function head() {
  return el('div', { class: 'vocab-head' }, el('span', { class: 'vocab-kicker', text: 'BGS Lexicon' }));
}

function lexiconBlock(lex) {
  const def = lex.definition ? clamp(lex.definition) : null;
  return el('div', { class: 'vocab-lex' },
    el('div', { class: 'vocab-name' }, link(lex.href, lex.label, 'View in BGS Vocabularies'), ' ', el('code', { text: lex.code }), lex.deprecated ? el('span', { class: 'tag', title: 'BGS marks this Lexicon entry as deprecated', text: 'deprecated' }) : null),
    el('table', { class: 'kv' },
      lex.rank ? kv('Rank', named(lex.rank)) : null,
      lex.age ? kv('Age', named(lex.age)) : null,
      lex.parent ? kv('Part of', named(lex.parent)) : null,
      lex.lithology ? kv('Lithology', clamp(lex.lithology, 'short')) : null,
    ),
    def,
  );
}

function named(ref) {
  return ref.href ? link(ref.href, ref.label) : el('span', { text: ref.label });
}

function link(href, text, title) {
  return href
    ? el('a', { href, target: '_blank', rel: 'noopener', title: title ?? 'Open in BGS Vocabularies', text: `${text} ↗` })
    : el('span', { text });
}

function clamp(text, size = 'long') {
  const p = el('p', { class: `clamp ${size}`, text });
  const more = el('button', { class: 'link more', type: 'button', text: 'more' });
  more.addEventListener('click', () => {
    const open = p.classList.toggle('open');
    more.textContent = open ? 'less' : 'more';
  });
  // Only offer "more" when the text is actually cut off.
  requestAnimationFrame(() => { if (p.scrollHeight <= p.clientHeight + 1) more.remove(); });
  return el('div', { class: 'clamp-wrap' }, p, more);
}

function kv(k, v) {
  return el('tr', {}, el('th', { text: k }), el('td', {}, v));
}

function staticLinks(links) {
  return el('div', { class: 'vocab' }, links.map((lk) => el('a', { href: lk.href, target: '_blank', rel: 'noopener', title: lk.title, text: `${lk.label} ↗` })));
}

function footnote(layer) {
  const { lex, rcs } = codesFromFile(layer.file);
  const codes = [lex, rcs].filter(Boolean).join(' + ');
  return el('div', { class: 'vocab-foot muted', text: `Code${rcs ? 's' : ''} ${codes} inferred from file ${layer.file} · live from data.bgs.ac.uk` });
}
