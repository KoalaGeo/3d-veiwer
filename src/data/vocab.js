// Live links from model layers to BGS vocabularies (Lexicon of Named Rock Units and the
// Rock Classification Scheme), read from data.bgs.ac.uk when the user asks for them.
//
// BGS model layer files are usually named after the Lexicon code, sometimes followed by an
// RCS lithology code:
//   "alv_1.g3d" -> ALV,  "ALV-XSZC.g3d" -> ALV + XSZC,  "TILL_A.g3d" -> TILL,  "w_ssg.g3d" -> SSG
// The codes are inferred from file names, so the viewer checks them live and, when a code has no
// Lexicon entry (e.g. CHLK), offers name matches from a SPARQL search instead.
//
// data.bgs.ac.uk URIs are BGS persistent identifiers (PIDs): adding ".html" redirects to the
// human-readable page on the BGS vocabulary server (vocab.bgs.ac.uk). Machine-readable data comes
// from the Prez API at data.bgs.ac.uk/object (JSON-LD) and data.bgs.ac.uk/sparql; both send CORS
// headers that allow any origin, so this works from GitHub Pages without a proxy.
//
// BGS content is subject to BGS licensing and its TDM policy
// (https://data.bgs.ac.uk/licences/tdm-policy.json): the viewer only displays it to the user.

const LEXICON_NS = 'http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/';
const RCS_NS = 'http://data.bgs.ac.uk/id/EarthMaterialClass/RockClassAll/';
const OBJECT_API = 'https://data.bgs.ac.uk/object?_mediatype=application/ld%2Bjson&uri=';
const SPARQL_API = 'https://data.bgs.ac.uk/sparql';
const SKOS = 'http://www.w3.org/2004/02/skos/core#';
const LEX = 'http://data.bgs.ac.uk/ref/Lexicon/';
const REG = 'http://purl.org/linked-data/registry#';

/** PID (canonical http URI) of a BGS Lexicon named rock unit, e.g. ALV. */
export const lexiconPid = (code) => LEXICON_NS + encodeURIComponent(code);
/** PID of a BGS Rock Classification Scheme class, e.g. XSZC. */
export const rcsPid = (code) => RCS_NS + encodeURIComponent(code);
/**
 * Human-readable page for a data.bgs.ac.uk PID: PID + ".html" redirects to vocab.bgs.ac.uk.
 * Other http(s) IRIs are returned as they are; anything else gives null (never used as a link).
 */
export function pidPage(pid) {
  const s = String(pid ?? '');
  const m = /^https?:\/\/data\.bgs\.ac\.uk\/(id\/[A-Za-z0-9/_.%-]+)$/.exec(s);
  if (m) return `https://data.bgs.ac.uk/${m[1]}.html`;
  return /^https?:\/\//.test(s) ? s : null;
}

/**
 * Codes inferred from a layer file name. `alt` is the Lexicon code without trailing digits
 * ("peat3" -> PEAT3, alt PEAT), tried when the code itself has no entry.
 * @returns {{lex: string|null, alt: string|null, rcs: string|null}}
 */
export function codesFromFile(file) {
  if (!file) return { lex: null, alt: null, rcs: null };
  const stem = String(file).replace(/(\.g3d)?(\.json)?$/i, '');
  const [lexPart, rcsPart] = stem.split('-');
  const tokens = lexPart.split('_').filter(Boolean);
  // Drop a one-letter prefix such as "w_" (weathered); trailing numbering/suffix tokens are ignored.
  while (tokens.length > 1 && tokens[0].length === 1) tokens.shift();
  const lex = tokens[0] && /^[A-Za-z][A-Za-z0-9]{1,9}$/.test(tokens[0]) ? tokens[0].toUpperCase() : null;
  const stripped = lex?.replace(/\d+$/, '');
  const alt = stripped && stripped !== lex && stripped.length >= 2 ? stripped : null;
  const rcs = rcsPart && /^[A-Z]{1,8}$/.test(rcsPart) ? rcsPart : null;
  return { lex, alt, rcs };
}

const GENERIC = new Set(('the and of with unit units bed beds member formation group subgroup supergroup complex undifferentiated '
  + 'undivided upper lower middle main deposit deposits sand sands gravel gravels clay clays silt silts sandstone sandstones '
  + 'mudstone mudstones siltstone siltstones limestone limestones').split(' '));
const words = (s) => new Set(String(s ?? '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3 && !GENERIC.has(w)));

/**
 * Whether a Lexicon name plausibly matches a layer's own name: they share a distinctive word,
 * or the layer name mentions the code. Unknown (true) when the layer name has no distinctive words.
 */
export function namesAgree(layerLabel, lexLabel, code) {
  const a = words(layerLabel);
  if (!a.size) return true;
  if (code && new RegExp(`\\b${code}\\b`, 'i').test(String(layerLabel))) return true;
  const b = words(lexLabel);
  for (const w of a) if (b.has(w)) return true;
  return false;
}

/** Static links (no network) for a layer. Only for BGS models. */
export function lexiconLinksFor(layer) {
  if (layer.sourceId !== 'bgs') return [];
  const { lex, alt, rcs } = codesFromFile(layer.file);
  const out = [];
  if (lex) out.push({ kind: 'lexicon', code: lex, alt, label: `Lexicon: ${lex}`, pid: lexiconPid(lex), href: pidPage(lexiconPid(lex)), title: `BGS Lexicon of Named Rock Units entry for ${lex} (code inferred from the layer file name)` });
  if (rcs) out.push({ kind: 'rcs', code: rcs, label: `Rock type: ${rcs}`, pid: rcsPid(rcs), href: pidPage(rcsPid(rcs)), title: `BGS Rock Classification Scheme entry for ${rcs} (code inferred from the layer file name)` });
  return out;
}

/** Words to search the Lexicon by name: the layer label without brackets, qualifiers or punctuation. */
export function searchTermFor(label) {
  return String(label ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+-\s+.*$/, ' ')
    .replace(/[^A-Za-z0-9 '-]/g, ' ')
    .replace(/'/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * A small client with an in-memory cache. `fetchImpl` is injectable for tests.
 * @param {typeof fetch} [fetchImpl]
 */
export function createVocabClient(fetchImpl = (...a) => fetch(...a)) {
  const nodes = new Map();

  /** The JSON-LD node for a PID, or null when the vocabulary has no such concept. */
  function node(pid) {
    if (!nodes.has(pid)) {
      nodes.set(pid, fetchImpl(OBJECT_API + encodeURIComponent(pid))
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          const list = Array.isArray(d) ? d : d?.['@graph'] ?? (d ? [d] : []);
          const n = list.find((x) => x['@id'] === pid);
          // The API answers 200 with an empty document for unknown PIDs.
          return n && n[SKOS + 'prefLabel'] ? n : null;
        })
        .catch((err) => { nodes.delete(pid); throw err; }));
    }
    return nodes.get(pid);
  }

  async function labelOf(pid) {
    if (!pid) return null;
    try {
      const n = await node(pid);
      return n ? { pid, label: literal(n, SKOS + 'prefLabel'), href: pidPage(pid) } : null;
    } catch {
      return null;
    }
  }

  /**
   * Details of a Lexicon unit, with names of its rank, age and parent. When `code` has no entry
   * and `alt` is given, `alt` is tried instead; `tried` lists the codes looked up.
   */
  async function lexicon(code, alt = null) {
    let pid = lexiconPid(code);
    let n = await node(pid);
    if (!n && alt) {
      const altN = await node(lexiconPid(alt));
      if (altN) { n = altN; pid = lexiconPid(alt); code = alt; }
    }
    if (!n) return { found: false, code, tried: alt ? [code, alt] : [code], pid, href: pidPage(pid) };
    const [rank, age, parent] = await Promise.all([
      labelOf(firstId(n, LEX + 'hasRockUnitRank')),
      labelOf(firstId(n, LEX + 'hasPredominantAge')),
      labelOf(firstId(n, SKOS + 'broader')),
    ]);
    return {
      found: true, code, pid, href: pidPage(pid), viaAlt: code === alt, deprecated: isDeprecated(n),
      label: literal(n, SKOS + 'prefLabel'),
      notation: literal(n, SKOS + 'notation') || code,
      definition: literal(n, SKOS + 'definition'),
      lithology: literal(n, LEX + 'hasLithologyDescription'),
      lithogenesis: literal(n, LEX + 'hasLithogenesisDescription'),
      rank, age, parent,
    };
  }

  /** Details of a Rock Classification Scheme class. */
  async function rockClass(code) {
    const pid = rcsPid(code);
    const n = await node(pid);
    if (!n) return { found: false, code, pid, href: pidPage(pid) };
    return { found: true, code, pid, href: pidPage(pid), label: literal(n, SKOS + 'prefLabel'), definition: literal(n, SKOS + 'definition'), deprecated: isDeprecated(n) };
  }

  /**
   * Lexicon units whose name contains the layer's name, shortest (most general) first. When the
   * whole name matches nothing, its longest distinctive word is tried ("Lias Group" -> "lias").
   * @returns {Promise<{term: string, items: {pid, label, code, href}[]}>}
   */
  async function suggest(label, limit = 5) {
    const full = searchTermFor(label);
    const word = [...words(full)].filter((w) => w.length >= 4).sort((a, b) => b.length - a.length)[0];
    let best = null;
    for (const term of [...new Set([full, word].filter((t) => t && t.length >= 3))]) {
      const items = await sparqlNames(term, limit);
      if (items.some((i) => !i.deprecated)) return { term, items };
      if (!best && items.length) best = { term, items };
    }
    return best ?? { term: full, items: [] };
  }

  /** Lexicon units whose name contains `term`; current entries first, then shortest names. */
  async function sparqlNames(term, limit) {
    const query = `PREFIX skos: <${SKOS}>
PREFIX reg: <${REG}>
SELECT ?c (SAMPLE(?l) AS ?label) (MAX(?dep) AS ?deprecated) WHERE {
  ?c skos:prefLabel ?l .
  FILTER(STRSTARTS(STR(?c), "${LEXICON_NS}"))
  FILTER(CONTAINS(LCASE(STR(?l)), "${term}"))
  OPTIONAL { ?c reg:status ?st }
  BIND(IF(BOUND(?st) && CONTAINS(LCASE(STR(?st)), "deprecated"), 1, 0) AS ?dep)
} GROUP BY ?c ORDER BY ?deprecated STRLEN(STR(?label)) LIMIT ${Number(limit) | 0}`;
    const r = await fetchImpl(`${SPARQL_API}?query=${encodeURIComponent(query)}`, { headers: { Accept: 'application/sparql-results+json' } });
    if (!r.ok) return [];
    const d = await r.json();
    return (d?.results?.bindings ?? [])
      .map((b) => {
        const pid = b.c?.value ?? '';
        // The code is the PID's last segment (some entries also carry numeric legacy notations).
        return { pid, label: b.label?.value, code: decodeURIComponent(pid.split('/').pop()), deprecated: b.deprecated?.value === '1', href: pidPage(pid) };
      })
      .filter((x) => x.href && x.label && x.pid.startsWith(LEXICON_NS));
  }

  return { lexicon, rockClass, suggest, labelOf };
}

function literal(n, p, lang = 'en') {
  const vals = n?.[p] ?? [];
  const pick = vals.find((v) => v['@language'] === lang) ?? vals.find((v) => '@value' in v);
  return pick ? String(pick['@value']) : '';
}

function isDeprecated(n) {
  return (n?.[REG + 'status'] ?? []).some((v) => /deprecated/i.test(v['@id'] ?? v['@value'] ?? ''));
}

function firstId(n, p) {
  return (n?.[p] ?? []).find((v) => v['@id'])?.['@id'] ?? null;
}

/** Shared client for the app. */
export const vocab = createVocabClient();
