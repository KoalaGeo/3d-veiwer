// Links from model layers to BGS vocabularies.
//
// BGS model layer files are usually named after the BGS Lexicon of Named Rock Units code,
// sometimes followed by a Rock Classification Scheme (RCS) lithology code:
//   "alv_1.g3d" -> ALV,  "ALV-XSZC.g3d" -> ALV + XSZC,  "TILL_A.g3d" -> TILL,  "w_ssg.g3d" -> SSG
// The codes are inferred from file names, so a link may occasionally point at a code that
// does not exist; the popup labels them as inferred.

const LEXICON_URI = 'https://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/';
const RCS_URI = 'https://data.bgs.ac.uk/id/EarthMaterialClass/RockName/';

/** @returns {{lex: string|null, rcs: string|null}} */
export function codesFromFile(file) {
  if (!file) return { lex: null, rcs: null };
  const stem = String(file).replace(/(\.g3d)?(\.json)?$/i, '');
  const [lexPart, rcsPart] = stem.split('-');
  const tokens = lexPart.split('_').filter(Boolean);
  // Drop a one-letter prefix such as "w_" (weathered) and trailing numbering/suffix tokens.
  while (tokens.length > 1 && tokens[0].length === 1) tokens.shift();
  const lex = tokens[0] && /^[A-Za-z]{2,8}$/.test(tokens[0]) ? tokens[0].toUpperCase() : null;
  const rcs = rcsPart && /^[A-Z]{1,8}$/.test(rcsPart) ? rcsPart : null;
  return { lex, rcs };
}

/** Links shown in the layer popup. Only for BGS models. */
export function lexiconLinksFor(layer) {
  if (layer.sourceId !== 'bgs') return [];
  const { lex, rcs } = codesFromFile(layer.file);
  const out = [];
  if (lex) out.push({ label: `Lexicon: ${lex}`, href: LEXICON_URI + lex, title: `BGS Lexicon of Named Rock Units entry for ${lex} (code inferred from the layer file name)` });
  if (rcs) out.push({ label: `Rock type: ${rcs}`, href: RCS_URI + rcs, title: `BGS Rock Classification Scheme entry for ${rcs} (code inferred from the layer file name)` });
  return out;
}
