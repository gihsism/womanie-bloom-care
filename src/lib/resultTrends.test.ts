import { describe, it, expect } from 'vitest';
import { buildResultTrends, resultGauge, resultDay, summariseTrend, withoutRepeatUploads, type ResultRow } from './resultTrends';
import { testKey } from './labFlags';

const row = (o: Partial<ResultRow> = {}): ResultRow => ({
  title: 'Ferritin',
  value: '20',
  unit: 'µg/L',
  reference_range: '15-150',
  status: 'normal',
  date_recorded: '2026-01-10',
  document_id: 'd1',
  data_type: 'lab_result',
  ...o,
});
const trendOf = (rows: ResultRow[], title = 'Ferritin') => buildResultTrends(rows).get(testKey({ title, data_type: 'lab_result' }));

describe('resultGauge (range bar on a result card)', () => {
  it('reads decimal commas in the value and the range', () => {
    // parseFloat("4,5") was 4; "3,5–5,0" matched "5-5" and drew no bar.
    expect(resultGauge('4,5', '3,5–5,0')).toEqual({ value: 4.5, low: 3.5, high: 5 });
    expect(resultGauge('4.5', '3.5 - 5.0')).toEqual({ value: 4.5, low: 3.5, high: 5 });
  });
  it('reads Swiss thousands and labelled ranges', () => {
    expect(resultGauge("1'250", "Referenzbereich: 150 - 1'000", { title: 'Thrombozyten', unit: '/µl' })).toBeNull(); // /µl window 5000+: implausible, flagged check
    expect(resultGauge("1'250", "1'000 - 2'000")).toEqual({ value: 1250, low: 1000, high: 2000 });
  });
  it('draws no bar for a bound, text, a one-sided range or no range', () => {
    expect(resultGauge('< 0.5', '0.1-1')).toBeNull();
    expect(resultGauge('negativ', 'negativ')).toBeNull();
    expect(resultGauge('3', '< 5')).toBeNull();
    expect(resultGauge('3', null)).toBeNull();
    expect(resultGauge(null, '1-5')).toBeNull();
  });
});

describe('resultDay', () => {
  it('shows the calendar day as printed, with or without a time', () => {
    expect(resultDay('2026-03-01')).toBe('1 Mar 2026');
    expect(resultDay('2026-03-01T00:00:00+00:00')).toBe('1 Mar 2026');
    expect(resultDay(null)).toBeNull();
  });
});

describe('buildResultTrends (Trend (n) on Records -> Results)', () => {
  it('reads decimal-comma values', () => {
    const t = trendOf([row({ value: '4,5', date_recorded: '2026-01-10' }), row({ value: '12,5', date_recorded: '2026-04-10' })]);
    expect(t?.data.map(d => d.value)).toEqual([4.5, 12.5]);
  });

  it('decimal-comma ranges become the healthy band', () => {
    const t = trendOf([
      row({ title: 'TSH', unit: 'mU/l', value: '2,1', reference_range: '0,27 - 4,2', date_recorded: '2026-01-10' }),
      row({ title: 'TSH', unit: 'mU/l', value: '4,9', reference_range: '0,27 - 4,2', date_recorded: '2026-04-10' }),
    ], 'TSH');
    expect(t?.data[1]).toMatchObject({ refLow: 0.27, refHigh: 4.2 });
  });

  it('one history for one test spelled two ways', () => {
    const t = trendOf([row({ title: 'Ferritin', date_recorded: '2026-01-10' }), row({ title: 'ferritin ', value: '30', date_recorded: '2026-04-10' })]);
    expect(t?.data).toHaveLength(2);
  });

  it('oldest first, from dates in any order', () => {
    const t = trendOf([
      row({ value: '30', date_recorded: '2026-06-01' }),
      row({ value: '10', date_recorded: '2026-01-01' }),
      row({ value: '20', date_recorded: '2026-03-01' }),
    ]);
    expect(t?.data.map(d => d.value)).toEqual([10, 20, 30]);
    expect(t?.data.map(d => d.date)).toEqual(['1 Jan 2026', '1 Mar 2026', '1 Jun 2026']);
  });

  it('plots only readings in the latest unit (spellings of one unit match)', () => {
    const glucose = (value: string, unit: string, date: string) => row({ title: 'Glucose', value, unit, date_recorded: date, reference_range: null });
    const t = trendOf([
      glucose('90', 'mg/dL', '2026-01-10'),
      glucose('5,1', 'mmol/L', '2026-04-10'),
      glucose('5,4', 'mmol/l', '2026-07-10'),
    ], 'Glucose');
    expect(t?.data.map(d => d.value)).toEqual([5.1, 5.4]);
    expect(t?.unit).toBe('mmol/l');
    const ug = trendOf([row({ unit: 'ug/l', date_recorded: '2026-01-10' }), row({ unit: 'mcg/L', value: '25', date_recorded: '2026-04-10' })]);
    expect(ug?.data).toHaveLength(2);
  });

  it('the same report uploaded twice is one point, not a two-reading trend', () => {
    const t = trendOf([row({ document_id: 'd1' }), row({ document_id: 'd2' })]);
    expect(t?.data).toHaveLength(1);
  });

  it('leaves out bounds, text and undated readings', () => {
    const t = trendOf([
      row({ value: '< 5', date_recorded: '2026-01-10' }),
      row({ value: 'see comment', date_recorded: '2026-02-10' }),
      row({ value: '20', date_recorded: null }),
      row({ value: '22', date_recorded: '2026-03-10' }),
    ]);
    expect(t?.data.map(d => d.value)).toEqual([22]);
  });

  it('uses the document\'s own number style for "1,250"', () => {
    // Document d1 writes decimal commas elsewhere, so its "1,250" is 1.25.
    const t = trendOf([
      row({ title: 'Kreatinin', unit: 'mg/dl', value: '1,250', reference_range: '0,5 - 1,1', document_id: 'd1', date_recorded: '2026-01-10' }),
      row({ title: 'Kreatinin', unit: 'mg/dl', value: '0,9', reference_range: '0,5 - 1,1', document_id: 'd2', date_recorded: '2026-04-10' }),
    ], 'Kreatinin');
    expect(t?.data.map(d => d.value)).toEqual([1.25, 0.9]);
  });
});

describe('summariseTrend', () => {
  it('compares first and last against the latest range', () => {
    const info = { unit: 'µg/L', latestStatus: 'normal', data: [
      { date: 'a', value: 10, refLow: 15, refHigh: 150 },
      { date: 'b', value: 30, refLow: 15, refHigh: 150 },
    ] };
    expect(summariseTrend('Ferritin', info)).toEqual({ title: 'Ferritin', trend: 'improving', detail: 'Back to a healthy range — great progress!' });
  });
});

describe('withoutRepeatUploads (All results list)', () => {
  it('lists a result from the same report uploaded twice once', () => {
    const a = row({ document_id: 'd1' });
    const b = row({ document_id: 'd2', title: 'ferritin', unit: 'ug/l' });
    expect(withoutRepeatUploads([a, b])).toEqual([a]);
  });
  it('keeps real repeats: another day, another value or another unit', () => {
    const rows = [
      row({ document_id: 'd1' }),
      row({ document_id: 'd2', date_recorded: '2026-02-10' }),
      row({ document_id: 'd3', value: '21' }),
      row({ document_id: 'd4', unit: 'ng/mL' }),
      row({ document_id: 'd5', date_recorded: null }),
    ];
    expect(withoutRepeatUploads(rows)).toHaveLength(5);
  });
  it('two rows of one report are both kept', () => {
    const rows = [row({ document_id: 'd1' }), row({ document_id: 'd1' })];
    expect(withoutRepeatUploads(rows)).toHaveLength(2);
  });
});
