// Medical review 2026-12-21 of qa-meno-1221 (docs/qa-2026-12-21-menopause.md,
// "Review round"): B1, B2, hormonal contraception, age caveats, non-blocking 1-4.
import { describe, it, expect } from 'vitest';
import { straw10Stage } from './straw10Stage';
import { medicineKind, medicineContext, medicinePriority } from './menopauseInsights';
import { hrtStatus } from './hrtQuestions';
import { postMenopauseBleedText, POST_MENOPAUSE_BLEED_TEXT, HRT_BLEED_TEXT, menopauseConfirmation, lastPeriodMonths } from './bodyMap';
import { lastPeriodTracker } from './menopauseTracker';

const NOW = new Date(2026, 11, 21, 15, 0);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ago = (days: number) => ymd(new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - days));
const day = (days: number) => ({ period_start_date: ago(days) });
const base = { menopausalFsh: false, now: NOW };

describe('medicine kinds: systemic HRT, hormonal contraception, other', () => {
  it('a hormonal coil or a contraceptive pill is contraception, not HRT', () => {
    for (const n of ['Mirena', 'Kyleena coil', 'Hormonal coil (IUS)', 'LNG-IUS', 'Cerazette', 'Desogestrel 75 mcg', 'Progestogen-only pill', 'Combined pill', 'Microgynon', 'Yaz', 'Slynd', 'Nexplanon implant', 'Depo-Provera', 'NuvaRing']) {
      expect(medicineKind(n), n).toBe('contraception');
      expect(medicinePriority(n), n).toBe(2);
    }
  });
  it('HRT names stay systemic HRT', () => {
    for (const n of ['Estradiol gel', 'Oestrogel', 'Utrogestan 100 mg', 'Femoston', 'HRT patch', 'Evorel Conti']) expect(medicineKind(n), n).toBe('hrt');
  });
  it('a contraception-only user gets no "I started Mirena ... HRT" questions', () => {
    expect(hrtStatus([{ name: 'Mirena', started_on: ago(400), active: true }], NOW).kind).toBe('none');
  });
  it('medicineContext: only medicines she still takes count', () => {
    const c = medicineContext([
      { name: 'Estradiol gel', started_on: ago(100), active: true },
      { name: 'Cerazette', started_on: ago(900), stopped_on: ago(500), active: false },
    ], NOW);
    expect(c).toEqual({ onHrt: true, contraception: null });
    expect(medicineContext([{ name: 'Mirena', active: true }], NOW).contraception).toBe('coil');
    expect(medicineContext([{ name: 'Cerazette', active: true }], NOW).contraception).toBe('systemic');
  });
});

describe('B1 a bleed on HRT is not the red-flag message', () => {
  it('Home: on HRT the bleed text explains the expected withdrawal bleed', () => {
    expect(postMenopauseBleedText(true)).toBe(HRT_BLEED_TEXT);
    expect(HRT_BLEED_TEXT).toBe('On HRT with a monthly progestogen, a regular bleed around the end of each pack is expected. Bleeding at other times, heavier or longer bleeds, or any bleeding after the first 6 months of continuous HRT should be checked by your doctor soon.');
    expect(postMenopauseBleedText(false)).toBe(POST_MENOPAUSE_BLEED_TEXT);
  });
  it('STRAW card on After menopause: on HRT the stage is bleed-on-hrt', () => {
    expect(straw10Stage([day(30)], { ...base, mode: 'post-menopause', onHrt: true }).stage).toBe('bleed-on-hrt');
    expect(straw10Stage([day(30)], { ...base, mode: 'post-menopause' }).stage).toBe('recent-bleed');
  });
  it('Menopause page: a bleed after 12 months without one, on HRT → bleed-on-hrt', () => {
    expect(straw10Stage([day(500), day(20)], { ...base, mode: 'menopause', onHrt: true }).stage).toBe('bleed-on-hrt');
  });
});

describe('B2 a long gap on the Menopause page may be a logging gap', () => {
  it('Menopause page: "Period after a long gap", conditional text', () => {
    const r = straw10Stage([day(500), day(472), day(20)], { ...base, mode: 'menopause' });
    expect(r.stage).toBe('gap-bleed');
  });
  it('After menopause keeps the firm bleed stage', () => {
    expect(straw10Stage([day(500), day(472), day(20)], { ...base, mode: 'post-menopause' }).stage).toBe('recent-bleed');
  });
});

describe('hormonal contraception: 12 months without a period does not confirm menopause (NG23 1.3.1/1.3.2)', () => {
  it('STRAW card: no postmenopause stage on a coil or the pill', () => {
    const r = straw10Stage([day(400)], { ...base, mode: 'menopause', contraception: 'coil' });
    expect(r.stage).toBe('contraception');
    expect(r.rationale).toBe('Hormonal contraception or a hormonal coil can stop periods, so 12 months without one does not confirm menopause. Ask your doctor.');
  });
  it('60+ days on the pill is not called the late transition either', () => {
    expect(straw10Stage([day(90)], { ...base, mode: 'menopause', contraception: 'systemic' }).stage).toBe('contraception');
  });
  it('FSH is not used on the pill / injection (NG23 1.3.5), but is on a coil', () => {
    const rows = [day(70), day(40), day(12)];
    expect(straw10Stage(rows, { ...base, menopausalFsh: true, mode: 'menopause', contraception: 'systemic' }).rationale).not.toMatch(/FSH/);
    expect(straw10Stage([day(20)], { ...base, menopausalFsh: true, mode: 'menopause', contraception: 'coil' }).stage).toBe('-1');
  });
  it('tracker and Home: no "Menopause reached" on contraception', () => {
    const t = lastPeriodTracker(ago(400), NOW, { contraception: 'coil' });
    expect(t?.stageName).not.toBe('Menopause reached');
    expect(t?.stageDescription).toMatch(/does not confirm menopause/);
    expect(menopauseConfirmation({ contraception: 'systemic', age: 50 }).reached).toBe(false);
  });
});

describe('age caveats for 12 months without a period (NG23 1.3.6, POI)', () => {
  it('under 40 → see a doctor (possible premature ovarian insufficiency)', () => {
    const c = menopauseConfirmation({ age: 37, contraception: null });
    expect(c.reached).toBe(false);
    expect(c.note).toMatch(/premature ovarian insufficiency/);
    expect(straw10Stage([day(400)], { ...base, mode: 'menopause', age: 37 }).rationale).toMatch(/premature ovarian insufficiency/);
  });
  it('40-45 → confirming may need an FSH test', () => {
    const c = menopauseConfirmation({ age: 43, contraception: null });
    expect(c.reached).toBe(true);
    expect(c.note).toMatch(/FSH blood test/);
  });
  it('over 45 → no extra note', () => {
    expect(menopauseConfirmation({ age: 52, contraception: null })).toEqual({ reached: true, note: null });
  });
});

describe('non-blocking review points', () => {
  it('1: an old 70-day gap (3 years ago) does not lock in -1', () => {
    const old = [day(1200), day(1130), day(1102)];
    const recent = [day(84), day(56), day(28), day(1)];
    expect(straw10Stage([...old, ...recent], { ...base, mode: 'menopause' }).stage).toBe('-3b');
  });
  it('2: with 3+ regular recent cycles, the cycles decide; FSH is supporting text', () => {
    const r = straw10Stage([day(57), day(29), day(1)], { ...base, menopausalFsh: true, mode: 'menopause' });
    expect(r.stage).toBe('-3b');
    expect(r.rationale).toMatch(/FSH/);
  });
  it('4: the tracker, Home and the STRAW card use one 12-month rule (calendar months)', () => {
    // 28 Feb 2026 -> 27 Feb 2027 is 364 days but 11 months; 21 Dec 2025 -> 21 Dec 2026 is 12 months.
    expect(lastPeriodTracker('2025-12-21', NOW)?.stage).toBe('reached');
    expect(lastPeriodTracker('2025-12-22', NOW)?.stage).not.toBe('reached');
    expect(lastPeriodMonths('2025-12-22', NOW)).toBe(11);
    expect(straw10Stage([{ period_start_date: '2025-12-22' }], { ...base, mode: 'menopause' }).stage).not.toBe('+1a');
  });
});
