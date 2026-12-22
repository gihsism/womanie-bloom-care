import { describe, it, expect } from 'vitest';
import { merge3 } from './merge3';

const bp = (date: string, systolic: number) => ({ date, systolic, diastolic: 80 });

describe('merge3: two edits of one saved value', () => {
  it('a stale phone adding a reading keeps the readings the laptop added since', () => {
    const base = [bp('2026-12-20', 120)];
    const laptop = [bp('2026-12-20', 120), bp('2026-12-21', 125)];
    const phone = [bp('2026-12-20', 120), bp('2026-12-22', 130)];
    expect(merge3(base, phone, laptop)).toEqual([bp('2026-12-20', 120), bp('2026-12-21', 125), bp('2026-12-22', 130)]);
  });

  it('a removal on one side and an addition on the other both hold', () => {
    const base = [bp('a', 1), bp('b', 2)];
    const mine = [bp('b', 2)]; // she deleted a
    const theirs = [bp('a', 1), bp('b', 2), bp('c', 3)];
    expect(merge3(base, mine, theirs)).toEqual([bp('b', 2), bp('c', 3)]);
  });

  it('newest-first lists keep an item added elsewhere at the top', () => {
    const base = [bp('b', 2)];
    const mine = [bp('m', 9), bp('b', 2)];
    const theirs = [bp('t', 5), bp('b', 2)];
    expect(merge3(base, mine, theirs)).toEqual([bp('t', 5), bp('m', 9), bp('b', 2)]);
  });

  it('two identical readings stay two', () => {
    const base = [bp('a', 1)];
    expect(merge3(base, [bp('a', 1), bp('a', 1)], [bp('a', 1)])).toEqual([bp('a', 1), bp('a', 1)]);
  });

  it('items with an id merge field by field (a tick here, a rename there)', () => {
    const base = { items: [{ id: 'x', label: 'Socks', packed: false }] };
    const mine = { items: [{ id: 'x', label: 'Socks', packed: true }] };
    const theirs = { items: [{ id: 'x', label: 'Warm socks', packed: false }, { id: 'y', label: 'Charger', packed: false }] };
    expect(merge3(base, mine, theirs)).toEqual({ items: [{ id: 'x', label: 'Warm socks', packed: true }, { id: 'y', label: 'Charger', packed: false }] });
  });

  it('objects merge key by key; the same key changed on both sides: hers wins', () => {
    const base = { a: 1, b: 1, c: 1 };
    expect(merge3(base, { a: 2, b: 1, c: 1 }, { a: 1, b: 3, c: 1, d: 4 })).toEqual({ a: 2, b: 3, c: 1, d: 4 });
    expect(merge3(base, { a: 2, b: 1, c: 1 }, { a: 5, b: 1, c: 1 })).toEqual({ a: 2, b: 1, c: 1 });
    // A key she removed (unchanged elsewhere) goes.
    expect(merge3(base, { a: 1, b: 1 }, { a: 1, b: 1, c: 1 })).toEqual({ a: 1, b: 1 });
  });

  it('nothing changed here: the stored value is kept as is', () => {
    const stored = [bp('a', 1), bp('b', 2)];
    expect(merge3([bp('a', 1)], [bp('a', 1)], stored)).toEqual(stored);
  });

  it('without a base (unknown) nothing is removed, only added', () => {
    expect(merge3(undefined, [bp('mine', 1)], [bp('theirs', 2)])).toEqual([bp('theirs', 2), bp('mine', 1)]);
    expect(merge3(undefined, { a: 1 }, { b: 2 })).toEqual({ b: 2, a: 1 });
  });

  it('plain values: hers', () => {
    expect(merge3('21:00', '08:00', '22:00')).toBe('08:00');
    expect(merge3(undefined, 'pill', null)).toBe('pill');
  });
});
