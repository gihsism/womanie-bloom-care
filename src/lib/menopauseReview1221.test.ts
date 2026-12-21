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
    expect(medicineContext([{ name: 'Cerazette', active: true }], NOW).contraception).toBe('progestogen-only');
    // combined / high-dose wins over a coil (it decides whether FSH can be read)
    expect(medicineContext([{ name: 'Mirena', active: true }, { name: 'Microgynon', active: true }], NOW).contraception).toBe('combined-or-high-dose');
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
  // Re-review B3: on HRT the Menopause page cannot read bleeds at all.
  it('Menopause page: a bleed after 12 months without one, on HRT → on-hrt', () => {
    expect(straw10Stage([day(500), day(20)], { ...base, mode: 'menopause', onHrt: true }).stage).toBe('on-hrt');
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
    expect(r.rationale).toBe(CONTRACEPTION_12M_TEXT);
  });
  it('60+ days on the pill is not called the late transition either', () => {
    expect(straw10Stage([day(90)], { ...base, mode: 'menopause', contraception: 'progestogen-only' }).stage).toBe('contraception');
  });
  it('FSH is not used on combined contraception / high-dose progestogen (NG23 1.3.5), but is on a coil', () => {
    const rows = [day(70), day(40), day(12)];
    expect(straw10Stage(rows, { ...base, menopausalFsh: true, mode: 'menopause', contraception: 'combined-or-high-dose' }).rationale).not.toMatch(/FSH/);
    expect(straw10Stage([day(20)], { ...base, menopausalFsh: true, mode: 'menopause', contraception: 'coil' }).stage).toBe('-1');
  });
  it('tracker and Home: no "Menopause reached" on contraception', () => {
    const t = lastPeriodTracker(ago(400), NOW, { contraception: 'coil' });
    expect(t?.stageName).not.toBe('Menopause reached');
    expect(t?.stageDescription).toMatch(/does not confirm menopause/);
    expect(menopauseConfirmation({ contraception: 'combined-or-high-dose', age: 50 }).reached).toBe(false);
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

// ---- Re-review of fd03f882 ----
import { UNDER_40_TEXT, AGE_40_45_TEXT } from './bodyMap';
import { contraceptionType } from './menopauseInsights';

describe('R-B1 local vaginal oestrogen, testosterone alone, progesterone cream are not "on HRT"', () => {
  it('keeps the firm bleed text for them', () => {
    for (const n of ['Vagifem', 'Ovestin cream', 'Estriol cream', 'Gynoflor', 'Imvaggis', 'Blissel gel', 'Intrarosa', 'Prasterone pessary', 'Estradiol vaginal tablet', 'Estring', 'Testogel', 'Testosterone gel', 'Progesterone cream']) {
      expect(medicineContext([{ name: n, active: true }], NOW).onHrt, n).toBe(false);
    }
  });
  it('systemic HRT still counts, also next to a coil in one entry', () => {
    for (const n of ['Estradiol gel', 'Elleste Duet', 'Climen', 'Kliovance', 'Angeliq', 'Novofem', 'FemSeven Conti', 'Progynova', 'Zumenon', 'Estradiol gel + testosterone']) {
      expect(medicineContext([{ name: n, active: true }], NOW).onHrt, n).toBe(true);
    }
    expect(medicineContext([{ name: 'Oestrogel with Mirena', active: true }], NOW)).toEqual({ onHrt: true, contraception: 'coil' });
  });
});

describe('R-B2 under 40: missed or infrequent periods → see a doctor (NG23 1.7.2)', () => {
  const u40 = { ...base, mode: 'menopause', age: 35 };
  it('60+ days without a period, a 60+ day gap, or a high FSH → see-doctor', () => {
    expect(straw10Stage([day(90)], u40).stage).toBe('see-doctor');
    expect(straw10Stage([day(130), day(40), day(10)], u40).stage).toBe('see-doctor');
    expect(straw10Stage([day(20)], { ...u40, menopausalFsh: true }).stage).toBe('see-doctor');
    expect(straw10Stage([day(90)], u40).rationale).toContain(UNDER_40_TEXT);
  });
  it('the text', () => {
    expect(UNDER_40_TEXT).toBe('Under 40, missed or infrequent periods are a reason to see your doctor: it can be premature ovarian insufficiency, which needs its own care.');
  });
  it('tracker: 60+ days under 40 is not "Late perimenopause"', () => {
    const t = lastPeriodTracker(ago(90), NOW, { age: 35 });
    expect(t?.stageName).toBe('Worth seeing your doctor');
    expect(t?.stageDescription).toBe(UNDER_40_TEXT);
  });
});

describe('R-B3 on HRT, the Menopause page cannot read bleeds as cycles', () => {
  const ON_HRT = 'On HRT, your bleeds are withdrawal bleeds, so they cannot show your stage.';
  it('STRAW: regular bleeds on HRT → on-hrt, not -3b', () => {
    const r = straw10Stage([day(57), day(29), day(1)], { ...base, mode: 'menopause', onHrt: true });
    expect(r.stage).toBe('on-hrt');
  });
  it('tracker: "Stage unclear", not "Still having periods"', () => {
    const t = lastPeriodTracker(ago(10), NOW, { onHrt: true });
    expect(t?.stageName).toBe('Stage unclear');
    expect(t?.stageDescription).toBe(ON_HRT);
  });
});

describe('R non-blocking: types, FSH note age, brands', () => {
  it('contraception types: coil, progestogen-only (FSH still readable), combined or high-dose progestogen (NG23 1.3.5)', () => {
    expect(contraceptionType('Mirena')).toBe('coil');
    for (const n of ['Cerazette', 'Nexplanon implant', 'Progestogen-only pill', 'Slynd']) expect(contraceptionType(n), n).toBe('progestogen-only');
    for (const n of ['Microgynon', 'Yasminelle', 'NuvaRing', 'Depo-Provera', 'Norethisterone 5 mg', 'Medroxyprogesterone', 'Provera', 'Primolut N']) expect(contraceptionType(n), n).toBe('combined-or-high-dose');
  });
  it('FSH ignored on combined / high-dose progestogen, read on the mini-pill / implant', () => {
    expect(straw10Stage([day(20)], { ...base, menopausalFsh: true, mode: 'menopause', contraception: 'progestogen-only' }).stage).toBe('-1');
    expect(straw10Stage([day(20)], { ...base, menopausalFsh: true, mode: 'menopause', contraception: 'combined-or-high-dose' }).stage).toBe('too-few');
  });
  it('FSH note only under 45 (45+ needs no test, NG23 1.3.1)', () => {
    expect(menopauseConfirmation({ age: 44 }).note).toBe(AGE_40_45_TEXT);
    expect(menopauseConfirmation({ age: 45 }).note).toBeNull();
  });
});

// ---- Re-review PASS, 4 follow-ups ----
import { menopauseHeroNote, CONTRACEPTION_12M_TEXT, CONTRACEPTION_GAP_TEXT } from './bodyMap';

describe('follow-ups after the PASS', () => {
  it('1: Home, Menopause mode, contraception at 2-11 months → the contraception gap text', () => {
    expect(menopauseHeroNote({ months: 3, mode: 'menopause', onHrt: false, contraception: 'coil', age: 48 })).toBe(CONTRACEPTION_GAP_TEXT);
    expect(menopauseHeroNote({ months: 1, mode: 'menopause', onHrt: false, contraception: 'coil', age: 48 })).toBeNull();
    expect(menopauseHeroNote({ months: 3, mode: 'menopause', onHrt: false, contraception: null, age: 48 })).toBeNull();
    expect(menopauseHeroNote({ months: 3, mode: 'menopause', onHrt: false, contraception: null, age: 35 })).toBe(UNDER_40_TEXT);
  });
  it('2: the contraception texts name progestogen tablets', () => {
    expect(CONTRACEPTION_12M_TEXT).toBe('Hormonal contraception, a hormonal coil or progestogen tablets can stop periods, so 12 months without one does not confirm menopause. Ask your doctor.');
    expect(CONTRACEPTION_GAP_TEXT).toMatch(/^Hormonal contraception, a hormonal coil or progestogen tablets can stop periods/);
  });
  it('3: Visanne / dienogest is high-dose progestogen; Femring is systemic HRT', () => {
    expect(contraceptionType('Visanne')).toBe('combined-or-high-dose');
    expect(contraceptionType('Dienogest 2 mg')).toBe('combined-or-high-dose');
    expect(medicineContext([{ name: 'Femring vaginal ring', active: true }], NOW).onHrt).toBe(true);
  });
  it('4: under 40, a period after a long gap on the Menopause page → see a doctor, not "after menopause"', () => {
    const r = straw10Stage([day(500), day(472), day(20)], { ...base, mode: 'menopause', age: 35 });
    expect(r.stage).toBe('see-doctor');
    expect(r.rationale).toContain(UNDER_40_TEXT);
    expect(r.rationale).not.toMatch(/after menopause/);
  });
});
