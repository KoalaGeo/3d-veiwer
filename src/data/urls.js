// URL helpers shared by the browser app and the Node mirror script (no DOM use here).

/**
 * Resolve a reference found inside a catalogue/project file against the URL of that file.
 *
 * Geo3D data published on MinIO is addressed through the console download API, e.g.
 *   https://host/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley/project.json
 * A relative asset path such as "assets/mgr.g3d" in that project.json must be resolved
 * inside the `prefix` query parameter, not against the URL path, giving
 *   https://host/api/v1/buckets/3ddata/objects/download?prefix=067_Knowsley/assets/mgr.g3d
 * Plain static hosting (nginx, GitHub Pages) uses ordinary URL resolution.
 *
 * @param {string} ref      absolute or relative reference
 * @param {string} baseUrl  absolute URL of the file that contained the reference
 * @returns {string} absolute URL
 */
export function resolveRef(ref, baseUrl) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) return ref; // already absolute
  const base = new URL(baseUrl);
  const prefix = base.searchParams.get('prefix');
  if (prefix !== null && /\/objects\/download\/?$/.test(base.pathname)) {
    const dir = prefix.includes('/') ? prefix.slice(0, prefix.lastIndexOf('/') + 1) : '';
    // Use a dummy origin to let URL do the "../" and "./" normalisation for us.
    const resolvedPath = new URL(ref, 'http://resolve.invalid/' + dir).pathname.slice(1);
    const out = new URL(base.toString());
    out.search = '';
    // Keep "/" unescaped inside prefix, matching how the publisher writes these links.
    return out.toString() + '?prefix=' + encodeURI(decodeURI(resolvedPath));
  }
  return new URL(ref, base).toString();
}

/** Pick a display string from a Geo3D multilingual value ({en: "...", pl: "..."}) or a plain string. */
export function pickLang(value, lang = 'en') {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    if (value[lang]) return value[lang];
    const first = Object.values(value).find((v) => typeof v === 'string' && v);
    return first ?? '';
  }
  return String(value);
}

/** Normalise "27700", "EPSG:27700", "epsg:27700" to "EPSG:27700". */
export function normaliseCrs(crs) {
  if (crs == null || crs === '') return 'EPSG:27700';
  const s = String(crs).trim();
  const m = s.match(/(\d{4,6})$/);
  return m ? `EPSG:${m[1]}` : s;
}
