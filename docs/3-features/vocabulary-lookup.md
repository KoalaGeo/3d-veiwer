---
title: Vocabulary Lookup
status: current
updated: 2026-12-20
---

# Vocabulary Lookup

> Live details of each unit from the BGS Lexicon of Named Rock Units and the Rock Classification Scheme.

## Overview

For BGS models, the inspect popup and the **info** button in the layer tree show a card about the
unit. The card reads the BGS vocabularies live from [data.bgs.ac.uk](https://data.bgs.ac.uk), which
allows any origin in its CORS header, so it works on GitHub Pages without a proxy.

---

## Codes from File Names

The model files carry no vocabulary codes, so the viewer infers them from layer file names.

| File | Lexicon code | Rock type (RCS) |
|------|--------------|-----------------|
| `alv_1.g3d` | ALV | – |
| `w_ssg.g3d` | SSG (one-letter prefix dropped) | – |
| `ALV-XSZC.g3d` | ALV | XSZC |
| `peat3.g3d` | PEAT3, then PEAT | – |
| `base model.g3d` | none | – |

The card always says that the code was inferred from the file name.

---

## Card Contents

| Field | Source |
|-------|--------|
| Name and code | `skos:prefLabel`, linked to the PID page |
| Rank | `hasRockUnitRank`, with its own label and link |
| Age | `hasPredominantAge`, with its own label and link |
| Part of | `skos:broader`, with its own label and link |
| Lithology | `hasLithologyDescription` |
| Definition | `skos:definition` (long text folds, with **more**) |
| Rock type | RCS `skos:prefLabel` |
| Deprecated tag | `reg:status` is deprecated |

### When the Code Does Not Match

| Situation | What the card shows |
|-----------|---------------------|
| Code has no entry | "No Lexicon entry for code X", then name matches marked "suggestions, not confirmed" |
| Code with digits has another meaning (e.g. `alv2`) | Tries the code without digits if its name fits the layer better |
| Entry name shares no distinctive word with the layer name | A warning that the code may be the wrong unit, plus name matches |
| data.bgs.ac.uk cannot be reached | Plain links to the PID pages |

Name matches come from a SPARQL search of Lexicon labels. Current entries come first, then shorter
names; deprecated entries are tagged. If the full layer name matches nothing current, the longest
distinctive word is searched instead.

---

## Identifiers and Endpoints

| Purpose | URL |
|---------|-----|
| Lexicon PID | `http://data.bgs.ac.uk/id/Lexicon/NamedRockUnit/<CODE>` |
| RCS PID | `http://data.bgs.ac.uk/id/EarthMaterialClass/RockClassAll/<CODE>` |
| Human page | PID with `https` and `.html` added, which redirects to vocab.bgs.ac.uk |
| Entry data | `https://data.bgs.ac.uk/object?_mediatype=application/ld%2Bjson&uri=<PID>` |
| Name search | `https://data.bgs.ac.uk/sparql?query=…` |

Unknown PIDs return HTTP 200 with no matching node, so "found" means a node with the PID as `@id`
and a `skos:prefLabel`.

---

## Coverage (December 2026)

| Measure | Count |
|---------|-------|
| BGS model units | 178 |
| Codes found | 162 (10 after dropping trailing digits) |
| Codes not found | 15 (14 get name suggestions) |
| No code in the file name | 1 |
| Found, with a name-mismatch warning | 13 |
| Rock-type codes found | 46 of 46 |

---

## Safety and Licence

- All text is set with `textContent`; links are limited to `http(s)` URLs
- Answers are cached in memory for the session
- BGS vocabulary content is shown to the user only. See the
  [BGS TDM policy](https://data.bgs.ac.uk/licences/tdm-policy.json) before reusing it

---

## Implementation

| Part | File |
|------|------|
| Codes, PIDs, JSON-LD and SPARQL client | `src/data/vocab.js` |
| Card | `src/viewer/vocabCard.js` |
