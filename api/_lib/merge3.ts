// Three-way merge of two edits of the same JSON value, for saves that used
// to replace a whole list or object in her account (last write wins).
//
//   base   = the value this device last saw in her account
//   mine   = what this device wants to save (base + her edit)
//   theirs = what is in her account now (base + edits saved elsewhere)
//
// The result keeps both sets of edits:
// - arrays: items she removed go, items she added come in, and items added
//   or removed elsewhere stay that way. An item is the same item when it
//   has the same `id` (merged field by field) or, without an id, the same
//   content; identical entries are counted, so two equal readings stay two;
// - objects: merged key by key (a key removed on one side and unchanged on
//   the other is removed);
// - anything else (a number, a text, a yes/no, or a change of type): her
//   own edit wins where both sides changed the same thing.
// `base` undefined (nothing known about what the device saw, e.g. an edit
// saved offline before the first sync): nothing is removed, only added or
// changed. That never loses data; at worst an item she deleted on this
// device comes back.

type Json = unknown;

const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === 'object' && !Array.isArray(v);

function canon(v: Json): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

export const sameJson = (a: Json, b: Json) => canon(a) === canon(b);

/** Identity of each item: its id when it has one, else its content plus how many equal ones came before it. */
function keyed(list: Json[]): Array<{ key: string; item: Json }> {
  const seen = new Map<string, number>();
  return list.map(item => {
    const id = isObj(item) && (typeof item.id === 'string' || typeof item.id === 'number') ? item.id : undefined;
    if (id !== undefined) return { key: `id:${typeof id}:${id}`, item };
    const c = canon(item);
    const n = seen.get(c) ?? 0;
    seen.set(c, n + 1);
    return { key: `v:${n}:${c}`, item };
  });
}

function mergeArrays(base: Json[] | undefined, mine: Json[], theirs: Json[]): Json[] {
  const b = new Map(keyed(base ?? []).map(e => [e.key, e.item]));
  const m = keyed(mine);
  const t = keyed(theirs);
  const mKeys = new Map(m.map(e => [e.key, e.item]));
  const tKeys = new Map(t.map(e => [e.key, e.item]));
  const out: Json[] = [];
  // Her order first: what she kept, unless it was removed elsewhere.
  for (const { key, item } of m) {
    const inBase = b.has(key);
    const inTheirs = tKeys.has(key);
    if (inBase && !inTheirs && base !== undefined) {
      // Removed elsewhere. Kept only if she changed it meanwhile (id items).
      if (sameJson(b.get(key), item)) continue;
    }
    out.push(inTheirs ? merge3(b.get(key), item, tKeys.get(key)) : item);
  }
  // Added elsewhere (not in what she saw, not in hers): at their place.
  t.forEach(({ key, item }, i) => {
    if (mKeys.has(key)) return;
    if (b.has(key) && base !== undefined) {
      // She removed it. Kept only if it was changed elsewhere meanwhile.
      if (sameJson(b.get(key), item)) return;
    }
    out.splice(Math.min(i, out.length), 0, item);
  });
  return out;
}

function mergeObjects(base: Record<string, Json> | undefined, mine: Record<string, Json>, theirs: Record<string, Json>): Record<string, Json> {
  const out: Record<string, Json> = {};
  const keys = [...Object.keys(theirs), ...Object.keys(mine).filter(k => !(k in theirs))];
  for (const k of keys) {
    const inM = k in mine && mine[k] !== undefined;
    const inT = k in theirs && theirs[k] !== undefined;
    const inB = !!base && k in base && base[k] !== undefined;
    if (inM && inT) { out[k] = merge3(inB ? base![k] : undefined, mine[k], theirs[k]); continue; }
    if (inM) {
      // Not in theirs: removed elsewhere (if she saw it and did not change it), else hers.
      if (inB && sameJson(base![k], mine[k])) continue;
      out[k] = mine[k];
      continue;
    }
    if (inT) {
      // Not in hers: she removed it (if she saw it unchanged), else added elsewhere.
      if (inB && sameJson(base![k], theirs[k])) continue;
      out[k] = theirs[k];
    }
  }
  return out;
}

export function merge3(base: Json | undefined, mine: Json, theirs: Json): Json {
  if (theirs === undefined || theirs === null) return mine;
  if (mine === undefined) return theirs;
  if (sameJson(mine, theirs)) return mine;
  if (base !== undefined && sameJson(mine, base)) return theirs; // Nothing changed here.
  if (base !== undefined && sameJson(theirs, base)) return mine; // Nothing changed elsewhere.
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    return mergeArrays(Array.isArray(base) ? base : undefined, mine, theirs);
  }
  if (isObj(mine) && isObj(theirs)) {
    return mergeObjects(isObj(base) ? base : undefined, mine, theirs);
  }
  return mine;
}
