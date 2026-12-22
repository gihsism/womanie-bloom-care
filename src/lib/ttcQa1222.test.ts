// QA 2026-12-22, trying to conceive: pure rules behind the fixes
// (docs/qa-2026-12-22-trying-to-conceive.md).
import { describe, it, expect } from 'vitest';
import { PREP_ITEMS } from './preconception';
import { periodLateHelp } from './periodLate';
import { ageSignal, amhSignal, cycleSignal, outlookBottomLine, outlookSignals } from './fertilityOutlook';
import { tipsForStage } from './ttcLifestyle';

describe('#3 folic acid: higher dose for risk groups (EEK 2015, NHS)', () => {
  it('the folic item names the groups and sends her to her doctor', () => {
    const body = PREP_ITEMS.find(i => i.id === 'folic')!.body;
    expect(body).toMatch(/^400 µg a day/);
    expect(body).toMatch(/Ask your doctor about a higher dose \(4 to 5 mg a day/);
    for (const g of [/diabetes/, /BMI over 30/, /epilepsy/, /neural tube defect/, /works against folic acid/]) expect(body).toMatch(g);
  });
});

describe('#1 period late red flags', () => {
  it('same lines on both stages that show the card', () => {
    for (const m of ['conception', 'menstrual-cycle']) {
      const t = periodLateHelp(m, -6)!.lines.join(' ');
      expect(t).toMatch(/ectopic pregnancy/);
      expect(t).toMatch(/Call 144/);
    }
  });
});

describe('#2 tipsForStage', () => {
  it('replaces only the caffeine + alcohol tip, only on conception', () => {
    const tips = ['Calcium', 'Reduce caffeine + alcohol if you notice they sharpen symptoms'];
    expect(tipsForStage(tips, 'menstrual-cycle')).toEqual(tips);
    const t = tipsForStage(tips, 'conception');
    expect(t[0]).toBe('Calcium');
    expect(t[1]).toMatch(/^Trying to conceive: no alcohol/);
  });
});

describe('#4-#6 fertility outlook rules', () => {
  it('AMH never counts toward the bottom line', () => {
    const s = amhSignal({ reserveLabel: 'diminished', note: 'Below the 5th percentile.' });
    expect(s.counts).toBe(false);
    expect(s.color).toBe('muted');
    expect(outlookBottomLine([s])).toBeNull();
  });

  it('age brackets: 35-39 name the 6-month rule, 40 is red', () => {
    expect(ageSignal(34).color).toBe('green');
    expect(ageSignal(35).detail).toMatch(/6 months/);
    expect(ageSignal(39).color).toBe('amber');
    expect(ageSignal(40).color).toBe('red');
    expect(ageSignal(null).hasData).toBe(false);
  });

  const starts = (gaps: number[]) => {
    const out = ['2026-01-01'];
    for (const g of gaps) {
      const [y, m, d] = out[out.length - 1].split('-').map(Number);
      const n = new Date(Date.UTC(y, m - 1, d + g));
      out.push(n.toISOString().slice(0, 10));
    }
    return out;
  };

  it('average cycle outside 25-35 days is red; inside, the spread decides', () => {
    expect(cycleSignal(starts([22, 22, 23])).color).toBe('red');
    expect(cycleSignal(starts([38, 38, 38])).color).toBe('red');
    expect(cycleSignal(starts([28, 28, 29])).color).toBe('green');
    expect(cycleSignal(starts([28, 28])).value).toMatch(/±0d/);
  });

  it('reads only the last 6 cycles (an old irregular stretch no longer counts)', () => {
    const s = starts([50, 20, 45, 28, 28, 28, 28, 28, 28]);
    expect(cycleSignal(s).color).toBe('green');
  });

  it('counts a DST change as a whole day (Europe: 29 March 2026)', () => {
    expect(cycleSignal(['2026-03-01', '2026-03-29', '2026-04-26']).value).toBe('±0d');
  });

  it('bottom line: green only from age and cycles', () => {
    const s = outlookSignals(30, { reserveLabel: 'diminished', note: 'x' }, starts([28, 28, 28]));
    expect(outlookBottomLine(s)).toMatch(/favourable/);
  });
});

describe('review fixes (pure)', () => {
  it('a single 90-day gap with too few other cycles: amber, not "unclear"', () => {
    const s = cycleSignal(['2026-01-01', '2026-04-01', '2026-04-29']);
    expect(s.color).toBe('amber');
    expect(s.detail).toMatch(/90 days/);
  });
  it('a red result stays red with the gap note added', () => {
    const s = cycleSignal(['2025-06-01', '2025-09-01', '2025-10-11', '2025-11-20', '2025-12-30']);
    expect(s.color).toBe('red');
    expect(s.detail).toMatch(/average 40 days.*One gap between periods was 92 days/);
  });
  it('tips end with a full stop', () => {
    expect(tipsForStage(['Reduce caffeine + alcohol'], 'conception')[0]).toMatch(/\.$/);
  });
});
