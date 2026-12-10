import { describe, it, expect, vi } from 'vitest';
import { emitEpdsSaved, latestEpdsDate, laterDay, onEpdsSaved } from './epdsHistory';

describe('latestEpdsDate', () => {
  it('the newest date in the history, whatever the order', () => {
    expect(latestEpdsDate(JSON.stringify([{ date: '2026-11-01' }, { date: '2026-12-02' }, { date: '2026-11-20' }]))).toBe('2026-12-02');
  });
  it('nothing usable: null', () => {
    expect(latestEpdsDate(null)).toBeNull();
    expect(latestEpdsDate('not json')).toBeNull();
    expect(latestEpdsDate('{"a":1}')).toBeNull();
    expect(latestEpdsDate(JSON.stringify([{ date: 'soon' }, null]))).toBeNull();
  });
});

describe('laterDay', () => {
  it('the later of two dates; either may be missing', () => {
    expect(laterDay('2026-11-01', '2026-12-02')).toBe('2026-12-02');
    expect(laterDay('2026-12-05', '2026-12-02')).toBe('2026-12-05');
    expect(laterDay(null, '2026-12-02')).toBe('2026-12-02');
    expect(laterDay('2026-12-02', undefined)).toBe('2026-12-02');
    expect(laterDay(null, null)).toBeNull();
  });
});

describe('onEpdsSaved', () => {
  it('tells listeners until they unsubscribe', () => {
    const cb = vi.fn();
    const off = onEpdsSaved(cb);
    emitEpdsSaved();
    off();
    emitEpdsSaved();
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
