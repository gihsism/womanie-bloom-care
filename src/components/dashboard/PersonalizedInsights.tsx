import { useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Sparkles, Link2 } from 'lucide-react';
import { labNumber, parseLabRange } from '@/lib/labValue';
import { isHighBy, isLowBy, labRangeWords, labSide, type LabSide } from '@/lib/labRange';
import { AMH_LOW_NG_ML, PROLACTIN_HIGH_NG_ML, TESTOSTERONE_HIGH_NG_DL } from '@/lib/labThresholds';
import { lpaHigh, shownValue, toConventional, type LabMarker } from '@/lib/labUnits';
import { fastingGlucoseHigh, hba1cPercent, homaIR as homaIRFrom, isHba1cIfcc, withUnit } from '@/lib/bloodSugar';
import { ICP_MOVEMENTS_LINE, PREGNANCY_NO_REACH_TODAY } from '@/lib/helpNumbers';

interface LabResult {
  title: string;
  value: string | null;
  unit: string | null;
  reference_range: string | null;
  status: string | null;
  date_recorded: string | null;
  data_type: string;
}

interface CrossInsight {
  title: string;
  emoji: string;
  connectedTests: string[];
  explanation: string;
  recommendation: string;
  severity: 'positive' | 'neutral' | 'attention' | 'urgent';
  /** "Ferritin 12 µg/L is below your lab's range (15-150)": the results behind it that her lab marks outside its own range. */
  labRange?: string;
}

interface PersonalizedInsightsProps {
  medicalData: LabResult[];
  lifeStage?: string | null;
}

/**
 * The first result matching one of the names. With a marker, `value` is in
 * the conventional unit the rules below compare against (Swiss SI units
 * converted, lib/labUnits.ts); `shown` is her own value and unit for the
 * sentence she reads.
 */
function findTest(data: LabResult[], names: string[], marker?: LabMarker): { value: number; shown: string; side: LabSide | null; status: string | null; raw: LabResult } | null {
  for (const name of names) {
    const match = data.find(
      d => d.data_type === 'lab_result' && d.title.toLowerCase().includes(name.toLowerCase()) && d.value && labNumber(d.value) !== null
    );
    if (match) {
      const lab = labNumber(match.value) as number;
      const value = marker ? toConventional(marker, lab, match.unit).value : lab;
      return { value, shown: shownValue(lab, match.unit, marker), side: labSide(match), status: match.status, raw: match };
    }
  }
  return null;
}


/**
 * Vitamin D counted as low: 20 ng/mL = 50 nmol/L (checked 2026-12-02:
 * Swiss Federal Commission for Nutrition EEK 2012 report on the BLV site,
 * EFSA 2016, US NIH/IOM: at least 50 nmol/L for bone health). The EEK
 * calls 75 nmol/L desirable in older people for fall and fracture prevention; the
 * menopause insight mentions it. 1 ng/mL = 2.496 nmol/L.
 */
const VIT_D_LOW_NG_ML = 20;

function generateCrossInsights(data: LabResult[], lifeStage?: string | null): CrossInsight[] {
  const insights: CrossInsight[] = [];
  // Below / above a line: her lab's own range or high / low flag decides
  // when the report gives one (lib/labRange.ts), else the app's line.
  const lo = <T extends { value: number; side: LabSide | null }>(t: T | null, line: number): t is T => !!t && isLowBy(t.side, t.value, line);
  // "More than twice the upper limit": twice her lab's upper limit when it printed one.
  const twiceUpper = (t: { value: number; raw: LabResult } | null, line: number) => {
    if (!t) return false;
    const r = parseLabRange(t.raw.reference_range, { title: t.raw.title, unit: t.raw.unit ?? undefined });
    const lab = labNumber(t.raw.value);
    return r && !r.check && r.high != null && lab != null ? lab > 2 * r.high : t.value > line;
  };
  const hi = <T extends { value: number; side: LabSide | null }>(t: T | null, line: number): t is T => !!t && isHighBy(t.side, t.value, line);
  // Stages with periods (PMS, cycle and fertility wording fits) vs not.
  const menopausal = lifeStage === 'menopause' || lifeStage === 'post-menopause';
  const cycling = !menopausal && lifeStage !== 'pregnancy' && lifeStage !== 'postpartum';

  const iron = findTest(data, ['Iron', 'Serum Iron'], 'iron');
  const ferritin = findTest(data, ['Ferritin']);
  const hemoglobin = findTest(data, ['Hemoglobin', 'Hb', 'Hgb'], 'hemoglobin');
  const vitD = findTest(data, ['Vitamin D', '25-OH Vitamin D', '25-Hydroxyvitamin D'], 'vitaminD');
  const vitB12 = findTest(data, ['Vitamin B12', 'B12', 'Cobalamin'], 'b12');
  const folate = findTest(data, ['Folate', 'Folic Acid'], 'folate');
  const tsh = findTest(data, ['TSH']);
  const glucose = findTest(data, ['Glucose', 'Fasting Glucose']);
  const hba1c = findTest(data, ['HbA1c', 'Hemoglobin A1c', 'Glycated Hemoglobin']);
  // Swiss labs report glucose in mmol/L and HbA1c often in mmol/mol: the
  // thresholds below work on any of those units (lib/bloodSugar.ts).
  const glucoseHigh = !!glucose && (glucose.side ? glucose.side === 'high' : fastingGlucoseHigh(glucose.value, glucose.raw.unit));
  const hba1cPct = hba1c ? hba1cPercent(hba1c.value, hba1c.raw.unit) : null;
  const cholesterol = findTest(data, ['Total Cholesterol', 'Cholesterol'], 'cholesterol');
  const ldl = findTest(data, ['LDL', 'LDL Cholesterol'], 'ldl');
  const hdl = findTest(data, ['HDL', 'HDL Cholesterol'], 'hdl');
  const crp = findTest(data, ['CRP', 'C-Reactive Protein', 'hs-CRP'], 'crp');
  const testosterone = findTest(data, ['Testosterone', 'Free Testosterone'], 'testosterone');
  const progesterone = findTest(data, ['Progesterone'], 'progesterone');
  const estradiol = findTest(data, ['Estradiol', 'E2'], 'estradiol');
  const calcium = findTest(data, ['Calcium'], 'calcium');
  const magnesium = findTest(data, ['Magnesium'], 'magnesium');
  const platelets = findTest(data, ['Platelets']);
  const wbc = findTest(data, ['White Blood Cells', 'WBC']);

  // Iron + Hemoglobin + Period connection
  if (lo(ferritin, 30)) {
    const relatedTests = ['Ferritin'];
    if (hemoglobin) relatedTests.push('Hemoglobin');
    if (iron) relatedTests.push('Iron');

    const isAnemic = lo(hemoglobin, 12);
    insights.push({
      title: isAnemic ? 'Low iron & anemia — may be linked to your periods' : 'Your iron stores are running low',
      emoji: '🩸',
      connectedTests: relatedTests,
      explanation: isAnemic
        ? 'Your ferritin (iron stores) and hemoglobin are both low. Heavy or prolonged periods are the most common cause of iron deficiency in women. This can cause fatigue, dizziness, and feeling cold.'
        : 'Your ferritin is below optimal. Even without full anemia, low ferritin can cause exhaustion, brain fog, and hair loss. Menstrual blood loss is a major contributor.',
      recommendation: isAnemic
        ? 'Talk to your doctor about iron supplementation. Track your period flow — if you soak through pads/tampons hourly or bleed more than 7 days, mention this.'
        : 'Consider iron-rich foods (red meat, spinach, lentils) or a supplement. Take with vitamin C to boost absorption. Avoid coffee/tea with iron-rich meals.',
      severity: isAnemic ? 'urgent' : 'attention',
    });
  }

  // Thyroid + Cycle irregularity
  const tshHigh = hi(tsh, 4.5);
  if (tsh && (tshHigh || lo(tsh, 0.4))) {
    const connectedTests = ['TSH'];
    if (progesterone) connectedTests.push('Progesterone');
    if (estradiol) connectedTests.push('Estradiol');

    insights.push({
      title: tshHigh
        ? 'Underactive thyroid may be affecting your cycle'
        : 'Overactive thyroid may be affecting your cycle',
      emoji: '🦋',
      connectedTests,
      explanation: tshHigh
        ? 'A high TSH can mean an underactive thyroid. That slows your metabolism and can make periods heavier, longer, or irregular. It can also cause fatigue, weight gain, and difficulty conceiving.'
        : 'A low TSH can mean an overactive thyroid. That speeds up metabolism and can make periods lighter, shorter, or absent. It can also cause anxiety, weight loss, and irregular ovulation.',
      recommendation: tshHigh
        ? 'Ask your doctor whether a re-test or treatment is needed; if the thyroid is underactive, treatment usually brings cycles back to normal. If you\'re trying to conceive, mention it early.'
        : 'Ask your doctor whether more thyroid tests are needed; if the thyroid is overactive, treatment can bring your cycle back to normal.',
      severity: 'attention',
    });
  }

  // Vitamin D + Mood + Cycle. Low = below 20 ng/mL (50 nmol/L, how Swiss
  // labs report it): the level BLV, EFSA and the US NIH treat as enough for
  // bone health; there is no agreed 30 ng/mL target (research round 3).
  if (lo(vitD, VIT_D_LOW_NG_ML)) {
    // PMS, cycles and fertility only for women who have periods; after
    // menopause the bone line (EEK 75 nmol/L) is what matters, unless the
    // calcium insight below already says it.
    const boneLine = menopausal && !calcium
      ? ' For older people the Swiss Federal Commission for Nutrition (EEK 2012) considers about 75 nmol/L (30 ng/mL) desirable to help prevent falls and fractures.'
      : '';
    insights.push({
      title: cycling ? 'Low vitamin D — can affect mood, energy, and fertility' : 'Low vitamin D — matters for your bones',
      emoji: '☀️',
      connectedTests: ['Vitamin D'],
      explanation: `Your vitamin D (${vitD.shown}) is below 50 nmol/L (20 ng/mL), the level Swiss and European nutrition bodies (BLV, EFSA) and the US NIH count as enough for bone health. ${cycling
        ? 'Vitamin D plays a role in mood regulation, immune function, and reproductive health. Low levels are linked to worse PMS symptoms, irregular cycles, and reduced fertility.'
        : 'Vitamin D also plays a role in muscle strength and immune function.'}${boneLine}`,
      recommendation: 'Ask your doctor whether you need a vitamin D supplement and how much; for a confirmed deficiency the doctor sets the dose. The everyday recommendation in Switzerland is 600 IU a day (800 IU over 65, BLV); do not take more than 4,000 IU a day without medical advice. Your doctor can tell you when to test again.',
      severity: 'attention',
    });
  }

  // B12 + Folate + Fertility
  if (lifeStage === 'conception' || lifeStage === 'ivf') {
    if (lo(folate, 5)) {
      insights.push({
        title: 'Low folate — important if you\'re trying to conceive',
        emoji: '🤰',
        connectedTests: ['Folate', ...(vitB12 ? ['Vitamin B12'] : [])],
        explanation: 'Folate is critical in the first weeks of pregnancy (often before you know you\'re pregnant). Low folate increases the risk of neural tube defects in the baby.',
        // 400 µg folic acid daily: USPSTF 2023 (library pmid-37526713, 0.4 to
        // 0.8 mg) and the Swiss BLV pregnancy brochure.
        recommendation: 'Start a prenatal vitamin with at least 400mcg of folic acid now, and ask your doctor whether you need more. Eat folate-rich foods: leafy greens, beans, citrus, and fortified cereals.',
        severity: 'urgent',
      });
    }
    if (lo(vitB12, 200)) {
      insights.push({
        title: 'Low B12 — may affect fertility and pregnancy',
        emoji: '💊',
        connectedTests: ['Vitamin B12'],
        explanation: 'Vitamin B12 is needed for healthy egg development and early pregnancy. Low B12 can cause fatigue, nerve problems, and may reduce fertility.',
        recommendation: 'Discuss B12 supplementation with your doctor. Good sources include meat, fish, eggs, and dairy. Vegans especially need B12 supplements.',
        severity: 'attention',
      });
    }
  }

  // Blood sugar + hormones (PCOS link)
  if (glucoseHigh && hi(testosterone, TESTOSTERONE_HIGH_NG_DL)) {
    insights.push({
      title: 'Elevated glucose + testosterone — possible PCOS pattern',
      emoji: '🔗',
      connectedTests: ['Glucose', 'Testosterone'],
      explanation: `Your testosterone is ${testosterone!.shown} (${labRangeWords(testosterone!.side, testosterone!.raw.reference_range) || 'above about 2.0 nmol/L (58 ng/dL), the usual upper limit for women on mass-spec tests (Haring 2012); immunoassays read higher, so compare with your lab\'s range'}). The combination of high blood sugar and elevated testosterone is often seen in PCOS (Polycystic Ovary Syndrome). Insulin resistance is common in PCOS and is thought to add to high testosterone, which can cause irregular periods, acne, and excess hair growth.`,
      recommendation: 'Ask your doctor about a PCOS evaluation. The 2023 international PCOS guideline recommends healthy eating and regular physical activity, with no one diet shown to be better than another; metformin may also be discussed.',
      severity: 'attention',
    });
  }

  // Cholesterol + Menopause
  if ((lifeStage === 'menopause' || lifeStage === 'post-menopause') && hi(ldl, 130)) {
    insights.push({
      title: 'Rising LDL cholesterol — common after menopause',
      emoji: '❤️',
      connectedTests: ['LDL Cholesterol', ...(hdl ? ['HDL Cholesterol'] : []), ...(cholesterol ? ['Total Cholesterol'] : [])],
      explanation: 'Estrogen naturally helps keep cholesterol in check. After menopause, declining estrogen often causes LDL ("bad" cholesterol) to rise. Heart disease risk increases for women post-menopause.',
      recommendation: 'Focus on heart-healthy foods, regular cardio exercise, and limiting saturated fats. Your doctor may discuss statins depending on your overall risk profile.',
      severity: 'attention',
    });
  }

  // Calcium + Vitamin D + Bone health (menopause)
  if ((lifeStage === 'menopause' || lifeStage === 'post-menopause') && lo(vitD, VIT_D_LOW_NG_ML) && calcium) {
    insights.push({
      title: 'Low vitamin D with menopause — bone health risk',
      emoji: '🦴',
      connectedTests: ['Vitamin D', 'Calcium'],
      explanation: 'After menopause, declining estrogen accelerates bone loss. Combined with low vitamin D, this increases your risk of osteoporosis and fractures. For older people the Swiss Federal Commission for Nutrition (EEK 2012) considers about 75 nmol/L (30 ng/mL) desirable to help prevent falls and fractures.',
      recommendation: 'Ask your doctor how much calcium and vitamin D you need. Everyday amounts: calcium about 950 mg a day up to age 65 and 1000-1200 mg from 66, mainly from food and, if needed, supplements; vitamin D 600 IU a day up to age 65 and 800 IU from 66 (Swiss BLV recommendation). Weight-bearing exercise helps maintain bone density. Ask whether a bone density scan (DXA) makes sense for you.',
      severity: 'attention',
    });
  }

  // CRP + Overall inflammation
  if (hi(crp, 3)) {
    const connected = ['CRP'];
    if (hi(wbc, 11)) connected.push('White Blood Cells');
    insights.push({
      title: 'Elevated inflammation markers',
      emoji: '🔥',
      connectedTests: connected,
      explanation: `Your C-reactive protein is elevated, indicating inflammation in your body. Chronic inflammation can ${cycling ? 'worsen PMS, affect fertility, and ' : ''}increase the risk of various conditions. It can be caused by infection, autoimmune conditions, or lifestyle factors.`,
      recommendation: 'CRP often rises for a short time with an infection or injury, so your doctor may repeat it. If it stays raised, they may look for the cause.',
      severity: 'attention',
    });
  }

  // Magnesium + PMS
  if (lo(magnesium, 1.7)) {
    insights.push({
      title: 'Low magnesium — may worsen PMS and cramps',
      emoji: '💫',
      connectedTests: ['Magnesium'],
      explanation: 'Some small studies link low magnesium with period cramps, PMS symptoms and headaches, but the evidence is limited. A single blood value does not always reflect the magnesium stored in your body.',
      recommendation: 'Magnesium-rich foods: nuts, seeds, whole grains, beans, leafy greens. If you are thinking about a supplement, ask your doctor or pharmacist first, especially if you have kidney problems or take other medicines.',
      severity: 'attention',
    });
  }

  // Pregnancy: Iron + Vitamin D + Folate combo
  if (lifeStage === 'pregnancy') {
    // Research round 11: the list shows her values only. The cut-offs
    // below are the app's own check, not targets (there is no agreed
    // 30 ng/mL vitamin D target, see round 3), so no "need ≥" figures.
    const issues = [];
    if (lo(ferritin, 30)) issues.push(`ferritin ${ferritin.shown}`);
    if (lo(vitD, VIT_D_LOW_NG_ML)) issues.push(`vitamin D ${vitD.shown}`);
    if (lo(folate, 5)) issues.push(`folate ${folate.shown}`);
    if (lo(vitB12, 200)) issues.push(`B12 ${vitB12.shown}`);

    if (issues.length >= 2) {
      insights.push({
        title: `Multiple nutritional gaps during pregnancy`,
        emoji: '⚠️',
        connectedTests: ['Ferritin', 'Vitamin D', 'Folate', 'Vitamin B12'].filter(t =>
          data.some(d => d.title.toLowerCase().includes(t.toLowerCase()))
        ),
        explanation: `${issues.length} of your results are on the low side: ${issues.join('; ')}. Labs and guidelines use different cut-offs, so your doctor or midwife judges which of them need treating. Pregnancy raises the need for several of these nutrients.`,
        recommendation: 'Discuss a comprehensive prenatal supplement plan with your doctor. A good prenatal vitamin plus individual supplements (especially iron and vitamin D) may be needed. Prioritize iron-rich foods and safe sun exposure.',
        severity: 'urgent',
      });
    }
  }

  // Pregnancy: Thyroid + Pregnancy risk
  if (lifeStage === 'pregnancy' && tsh && (tsh.value > 2.5 || tsh.value < 0.1)) {
    const connected = ['TSH'];
    if (progesterone) connected.push('Progesterone');
    insights.push({
      title: tsh.value > 2.5 ? 'Thyroid needs monitoring during pregnancy' : 'Thyroid overactive — monitor in pregnancy',
      emoji: '🦋',
      connectedTests: connected,
      explanation: tsh.value > 2.5
        ? `Your TSH (${tsh.value}) is above 2.5. Labs should use pregnancy ranges; without them, the American Thyroid Association (2026) uses 0.1-4.0 in the first trimester, and women on thyroid medicine are usually kept below 2.5. Untreated underactive thyroid in pregnancy is linked to miscarriage and preeclampsia.`
        : `Your TSH (${tsh.value}) is very low, suggesting overactive thyroid. This needs close monitoring during pregnancy as it can affect baby's growth.`,
      // Research round 10: "every 4-6 weeks" removed; the ATA 2026 item in
      // the library gives no interval, so the doctor sets it.
      recommendation: 'Your doctor or midwife will usually recheck TSH during pregnancy and tell you how often. If you take thyroid medicine, the dose may need to change as pregnancy goes on.',
      severity: tsh.value > 4 || tsh.value < 0.1 ? 'urgent' : 'attention',
    });
  }

  // Pregnancy: Platelets + Liver enzymes (HELLP risk)
  if (lifeStage === 'pregnancy') {
    const alt = findTest(data, ['ALT'], 'alt');
    const ast = findTest(data, ['AST'], 'ast');
    const lowPlatelets = lo(platelets, 150);
    const highLiver = hi(alt, 35) || hi(ast, 35);

    // Medical review of the cross-stage QA (MUST 4, also-do 4): "needs
    // checking today", not "immediate"; a stricter second threshold
    // (platelets < 100 and ALT or AST more than twice the upper limit, 2 x 35)
    // goes to the maternity unit now.
    // Numbers, not the lab's flag: lo / hi return true for any lab-flagged
    // value (lib/labRange isLowBy / isHighBy), which would send platelets
    // 140 (L) + ALT 40 (H) here (final medical check of c5ca4555).
    const severe = !!platelets && platelets.value < 100 && (twiceUpper(alt, 70) || twiceUpper(ast, 70));
    const symptomsNow = 'A severe headache, vision changes, pain under your ribs on the right, or nausea and vomiting: call the maternity unit now, day or night.';
    if (lowPlatelets && highLiver) {
      insights.push(severe ? {
        title: 'Very low platelets + high liver enzymes — call the maternity unit now',
        emoji: '🚨',
        connectedTests: ['Platelets', ...(alt ? ['ALT'] : []), ...(ast ? ['AST'] : [])],
        explanation: 'Platelets below 100 together with liver enzymes more than twice the upper limit during pregnancy can indicate HELLP syndrome, a serious pregnancy complication. This needs to be checked now.',
        recommendation: `Call the maternity unit (labour ward) of your hospital now, day or night, or your doctor if they can see you straight away. Do NOT wait for your next scheduled visit. ${symptomsNow}`,
        severity: 'urgent',
      } : {
        title: 'Low platelets + elevated liver enzymes — needs checking today',
        emoji: '🚨',
        connectedTests: ['Platelets', ...(alt ? ['ALT'] : []), ...(ast ? ['AST'] : [])],
        explanation: 'The combination of low platelets and elevated liver enzymes during pregnancy can indicate HELLP syndrome, a serious pregnancy complication. This needs medical review today, not at your next visit.',
        recommendation: `Contact your doctor today. Do NOT wait for your next scheduled visit. ${PREGNANCY_NO_REACH_TODAY} ${symptomsNow}`,
        severity: 'urgent',
      });
    }
  }

  // Vitamin D + Calcium absorption
  if (lo(vitD, 20) && lo(calcium, 8.5)) {
    insights.push({
      title: 'Low vitamin D is impairing calcium absorption',
      emoji: '🦴',
      connectedTests: ['Vitamin D', 'Calcium'],
      explanation: 'Your vitamin D is very low, and your calcium is also below normal. Vitamin D is essential for absorbing calcium from food. Without enough D, your body can\'t use the calcium you consume, weakening bones.',
      recommendation: 'Ask your doctor about treating the low vitamin D: for a confirmed deficiency the doctor sets the dose, which is often higher than the everyday amount, and checks your calcium again. The everyday recommendation in Switzerland is 600 IU a day (800 IU over 65, BLV). Do not take more than 4,000 IU a day without medical advice (the adult upper limit set by EFSA and the US NIH). Get calcium from dairy, fortified foods, or supplements.',
      severity: 'attention',
    });
  }

  // Iron + B12 + Folate — triple deficiency = fatigue combo
  if (lo(ferritin, 30) && lo(vitB12, 300) && lo(folate, 10)) {
    insights.push({
      // Research round 10: "energy should improve within 4-8 weeks" and the
      // three-supplement plan were unsourced; the doctor decides treatment.
      title: 'Iron, B12 and folate all low: can add to tiredness',
      emoji: '😴',
      connectedTests: ['Ferritin', 'Vitamin B12', 'Folate'],
      explanation: 'Iron, B12, and folate all contribute to making healthy red blood cells. When all three are low, you may feel tired, find it harder to concentrate, or notice hair loss.',
      recommendation: 'Ask your doctor which of the three need treating and how (food, tablets or, for B12, sometimes injections). They usually recheck your blood afterwards to see if it worked.',
      severity: 'attention',
    });
  }

  // Inflammation + Thyroid connection
  if (hi(crp, 3) && hi(tsh, 4)) {
    insights.push({
      title: 'Inflammation may be linked to your thyroid',
      emoji: '🔗',
      connectedTests: ['CRP', 'TSH'],
      explanation: 'You have both elevated inflammation (CRP) and an underactive thyroid (TSH). Autoimmune thyroiditis (Hashimoto\'s) is the most common cause of hypothyroidism and causes chronic inflammation. The two conditions feed each other.',
      recommendation: 'Ask your doctor to check thyroid antibodies (anti-TPO) if not already tested. Treating the thyroid often helps reduce inflammation too.',
      severity: 'attention',
    });
  }

  // ═══ PCOS PATTERN (expanded) ═══
  const lh = findTest(data, ['LH', 'Luteinizing Hormone']);
  const fsh = findTest(data, ['FSH', 'Follicle Stimulating Hormone', 'Follicle-Stimulating Hormone']);
  const amh = findTest(data, ['AMH', 'Anti-Mullerian Hormone', 'Anti-Müllerian Hormone'], 'amh');
  const shbg = findTest(data, ['SHBG', 'Sex Hormone Binding Globulin']);
  const insulin = findTest(data, ['Insulin', 'Fasting Insulin']);

  if (lh && fsh && fsh.value > 0 && lh.value / fsh.value > 2) {
    const connected = ['LH', 'FSH'];
    if (testosterone) connected.push('Testosterone');
    if (amh) connected.push('AMH');
    const hasHighT = hi(testosterone, TESTOSTERONE_HIGH_NG_DL);
    // No fixed AMH line (2023 PCOS guideline: no agreed cut-off): only her lab's own high flag.
    const hasHighAMH = amh?.side === 'high';
    insights.push({
      title: 'LH/FSH ratio suggests possible PCOS pattern',
      emoji: '🔬',
      connectedTests: connected,
      explanation: `Your LH/FSH ratio is ${(lh.value / fsh.value).toFixed(1)} (a ratio above about 2 is sometimes seen in PCOS, but it is not one of the diagnostic criteria of the 2023 international PCOS guideline).${hasHighT ? ' Combined with elevated testosterone, this strengthens a PCOS pattern.' : ''}${hasHighAMH ? ` Your lab flags your AMH of ${amh!.shown} as high, which is common in PCOS (the 2023 guideline sets no AMH cut-off, so your lab's range is the guide).` : ''} PCOS affects roughly 1 in 10 women (about 8 to 12 in 100 depending on the criteria used; 2026 global review, library pmid-41528735) and can cause irregular periods, acne, excess hair growth, and fertility challenges.`,
      recommendation: 'Ask your doctor about a full PCOS evaluation (the 2023 international guideline diagnoses PCOS in adults with two of three: high androgens or their signs, irregular or absent ovulation, polycystic ovaries on ultrasound or a high AMH, once other causes are ruled out). It recommends healthy eating and regular physical activity, with no one diet shown to be better than another.',
      severity: 'attention',
    });
  }

  // Insulin resistance pattern
  if (insulin && glucose && insulin.value > 0 && glucose.value > 0) {
    const homaIR = homaIRFrom(insulin.value, insulin.raw.unit, glucose.value, glucose.raw.unit);
    if (homaIR >= 2.0) {
      insights.push({
        title: `HOMA-IR ${homaIR.toFixed(1)}: a possible sign of insulin resistance`,
        emoji: '📊',
        connectedTests: ['Fasting Insulin', 'Glucose'],
        explanation: `Your HOMA-IR is ${homaIR.toFixed(1)}. HOMA-IR is a rough estimate worked out from fasting insulin and glucose. There is no single agreed cut-off, and insulin tests differ between labs, so one value is only a guide. A higher value can mean your body needs more insulin to control blood sugar. Insulin resistance is common in PCOS and is linked to a higher risk of type 2 diabetes.`,
        recommendation: 'Focus on reducing refined carbohydrates, regular exercise (both cardio and strength training), and maintaining a healthy weight. Your doctor may discuss metformin or inositol supplements.',
        severity: 'attention',
      });
    }
  }

  // Low SHBG amplifying androgens
  if (lo(shbg, 18)) {
    insights.push({
      title: 'Low SHBG — may amplify androgen effects',
      emoji: '🧬',
      connectedTests: ['SHBG', ...(testosterone ? ['Testosterone'] : [])],
      explanation: `Your SHBG (Sex Hormone Binding Globulin) is ${shbg.shown}, which is ${labRangeWords(shbg.side, shbg.raw.reference_range) || 'below the usual range (<18 nmol/L)'}. Low SHBG means more free testosterone is active in your body, even if total testosterone appears normal. This can cause acne, hirsutism, and hair loss.`,
      recommendation: 'Low SHBG is often linked to insulin resistance. Addressing insulin resistance (exercise, dietary changes) can help raise SHBG naturally. Your doctor may calculate your Free Androgen Index for a clearer picture.',
      severity: 'attention',
    });
  }

  // ═══ ENDOMETRIOSIS MARKERS ═══
  const ca125 = findTest(data, ['CA-125', 'CA125', 'Cancer Antigen 125']);
  const nlr = findTest(data, ['NLR', 'Neutrophil-to-Lymphocyte Ratio']);
  if (hi(ca125, 35)) {
    const connected = ['CA-125'];
    if (crp) connected.push('CRP');
    if (nlr) connected.push('NLR');
    insights.push({
      title: 'Raised CA-125: worth discussing with your doctor',
      emoji: '🔍',
      connectedTests: connected,
      explanation: `Your CA-125 is ${ca125.shown} (${labRangeWords(ca125.side, ca125.raw.reference_range) || 'many labs use under 35 U/mL'}). CA-125 is often higher in endometriosis, mostly in more advanced stages, but it can also rise during a period, with ovarian cysts or with pelvic infection. A normal value does not rule endometriosis out.${hi(crp, 3) ? ' Your elevated CRP supports an inflammatory process.' : ''}`,
      recommendation: 'If you experience painful periods, chronic pelvic pain, or pain during intercourse, discuss endometriosis evaluation with your doctor. The ESHRE endometriosis guideline (2022) advises against using CA-125 or other blood tests to diagnose endometriosis.',
      severity: 'attention',
    });
  }

  // ═══ FERTILITY / OVARIAN RESERVE ═══
  if (lo(amh, AMH_LOW_NG_ML) && lifeStage !== 'menopause') {
    const connected = ['AMH'];
    if (fsh) connected.push('FSH');
    insights.push({
      title: 'Low AMH — your ovarian reserve may be declining',
      emoji: '🥚',
      connectedTests: connected,
      // Research round 10: "the low threshold of 1.1 ng/mL" removed (no
      // source in the library; labs and ages differ, so her lab's range wins).
      explanation: `Your AMH is ${amh.shown}, which is on the low side for many labs. AMH falls with age and labs use different methods, so compare it with your lab's range and talk it through with your doctor.${fsh && fsh.value > 10 ? ` Combined with your elevated FSH (${fsh.value}), this suggests diminished ovarian reserve.` : ''} AMH reflects the number of remaining eggs and declines before FSH rises, making it an early indicator.`,
      recommendation: lifeStage === 'conception' || lifeStage === 'ivf'
        ? 'Discuss your fertility timeline with a reproductive endocrinologist. Low AMH doesn\'t mean you can\'t conceive, but earlier intervention may be beneficial. IVF protocols can be adjusted for lower reserve.'
        : 'If you\'re considering having children in the future, this is worth discussing with your doctor sooner rather than later. Egg freezing may be an option to preserve fertility.',
      severity: lifeStage === 'conception' || lifeStage === 'ivf' ? 'urgent' : 'attention',
    });
  }

  // Day 3 FSH elevated (fertility concern)
  if (fsh && fsh.value > 10 && lifeStage !== 'menopause' && lifeStage !== 'perimenopause') {
    if (!amh || !lo(amh, AMH_LOW_NG_ML)) { // Don't duplicate if already covered by AMH insight
      insights.push({
        title: fsh.value > 15 ? 'Elevated FSH — may indicate reduced ovarian reserve' : 'FSH is borderline — worth monitoring',
        emoji: '📈',
        connectedTests: ['FSH', ...(estradiol ? ['Estradiol'] : [])],
        explanation: `Your FSH is ${fsh.value} IU/L.${fsh.value > 15 ? ' Results above 15 can go with a lower egg reserve; on their own they don\'t tell you your chances.' : ' Results of 10-15 are worth keeping an eye on.'}${estradiol && estradiol.value > 80 ? ` Note: your estradiol is ${estradiol.shown} which may be masking an even higher FSH — these must be interpreted together.` : ''}`,
        recommendation: 'If you\'re planning pregnancy, discuss these results with a fertility specialist. AMH and antral follicle count provide a more complete picture of ovarian reserve.',
        severity: fsh.value > 15 ? 'attention' : 'neutral',
      });
    }
  }

  // ═══ PERIMENOPAUSE / MENOPAUSE TRANSITION ═══
  if (fsh && fsh.value > 25 && estradiol && estradiol.value < 50 && lifeStage !== 'menopause') {
    insights.push({
      title: 'Your hormone levels suggest perimenopause or menopause transition',
      emoji: '🌙',
      connectedTests: ['FSH', 'Estradiol'],
      explanation: `Your FSH (${fsh.value} IU/L) is elevated and estradiol (${estradiol.shown}) is declining. This pattern indicates your ovaries are producing less estrogen.${fsh.value > 30 && estradiol.value < 30 ? ' Menopause is defined as 12 months without a period, so if that applies to you, this fits; your doctor can confirm.' : ' With erratic cycles, this is consistent with perimenopause.'}`,
      recommendation: 'Discuss symptom management options with your doctor. Consider bone density screening, cardiovascular risk assessment, and whether hormone therapy might be appropriate for you.',
      severity: 'attention',
    });
  }

  // ═══ BONE HEALTH (menopause + general) ═══
  const pth = findTest(data, ['PTH', 'Parathyroid Hormone', 'Intact PTH'], 'pth');
  const ctx = findTest(data, ['CTX', 'C-Telopeptide', 'Beta-CrossLaps'], 'ctx');
  const p1np = findTest(data, ['P1NP', 'Procollagen Type I']);

  if (lo(vitD, 20) && hi(pth, 65)) {
    insights.push({
      title: 'Low vitamin D is driving elevated PTH — bone loss risk',
      emoji: '🦴',
      connectedTests: ['Vitamin D', 'PTH', ...(calcium ? ['Calcium'] : [])],
      explanation: `Your vitamin D is very low (${vitD.shown}) and your PTH is elevated (${pth.shown}). When vitamin D is low, PTH can rise to keep blood calcium steady, partly by taking calcium from the bones (secondary hyperparathyroidism).`,
      recommendation: 'Ask your doctor about treating the low vitamin D: for a confirmed deficiency the doctor sets the dose (often higher than the everyday amount) and the target level. Raising vitamin D usually lowers PTH again, which can reduce the pull on your bones. The everyday recommendation in Switzerland is 600 IU a day (800 IU over 65, BLV); do not take more than 4,000 IU a day without medical advice (EFSA and US NIH upper limit). A recheck in about 3 months is an app reminder, not a guideline.',
      severity: 'attention',
    });
  }

  if (ctx && p1np) {
    if (hi(ctx, 0.5) && lo(p1np, 30)) {
      insights.push({
        title: 'Bone markers: breakdown on the high side, building on the low side',
        emoji: '🦴',
        connectedTests: ['CTX', 'P1NP'],
        explanation: `Your CTX (bone breakdown marker) is ${ctx.shown} while P1NP (bone building marker) is only ${p1np.value} μg/L. This pattern can mean bone is being broken down faster than it is built, but these markers change with the time of day, food and recent fractures, and are mainly used to follow treatment, not to diagnose bone loss (IOF/IFCC); a bone density scan shows your bones directly.`,
        recommendation: 'Discuss osteoporosis prevention with your doctor. This may include calcium + vitamin D supplementation, weight-bearing exercise, and possibly medication. A DEXA scan can assess your current bone density.',
        severity: 'urgent',
      });
    }
  }

  // ═══ AUTOIMMUNE PATTERNS ═══
  const antiTPO = findTest(data, ['Anti-TPO', 'Thyroid Peroxidase Antibody', 'TPO Antibody']);
  const rf = findTest(data, ['RF', 'Rheumatoid Factor']);
  const antiCCP = findTest(data, ['Anti-CCP', 'Cyclic Citrullinated Peptide']);

  if (hi(antiTPO, 35)) {
    const connected = ['Anti-TPO'];
    if (tsh) connected.push('TSH');
    insights.push({
      title: 'Positive thyroid antibodies — Hashimoto\'s thyroiditis',
      emoji: '🦋',
      connectedTests: connected,
      explanation: `Your anti-TPO is ${antiTPO.shown} (${labRangeWords(antiTPO.side, antiTPO.raw.reference_range) || 'positive above 35 IU/mL on many tests'}). This indicates your immune system is attacking your thyroid gland (Hashimoto's). Hashimoto's is much more common in women than in men.${hi(tsh, 4) ? ` Your elevated TSH (${tsh.value}) suggests the thyroid is already underperforming.` : ' Your thyroid function may still be normal now, but monitoring is important.'}`,
      recommendation: hi(tsh, 4)
        // Research round 10: no medicine advice, recheck interval or TSH
        // target in the app's voice (none of them is sourced here).
        ? 'Ask your doctor whether you need thyroid medicine. If you start it, your doctor rechecks TSH to find the right dose. If you are trying to conceive or are pregnant, tell your doctor, as the targets are different then.'
        // Round 11: no fixed recheck interval (unsourced); "many ...
        // eventually" overstated how often the thyroid becomes underactive.
        : 'Ask your doctor when to recheck your TSH. Some people with positive antibodies develop an underactive thyroid over the years. If you notice tiredness, weight gain or irregular periods, ask for a check sooner.',
      severity: hi(tsh, 4) ? 'attention' : 'neutral',
    });
  }

  if (hi(rf, 14) && hi(antiCCP, 5)) {
    insights.push({
      title: 'Both RA markers positive — high specificity for rheumatoid arthritis',
      emoji: '🤲',
      connectedTests: ['Rheumatoid Factor', 'Anti-CCP'],
      explanation: `Both your RF (${rf.value}) and anti-CCP (${antiCCP.value}) are elevated. Anti-CCP is highly specific for rheumatoid arthritis. When both are positive, the specificity is very high. RA is more common in women than in men.`,
      recommendation: 'See a rheumatologist for evaluation. Early treatment with disease-modifying therapy (DMARDs) can prevent joint damage. Don\'t wait for symptoms to worsen.',
      severity: 'attention',
    });
  }

  // ═══ APS (ANTIPHOSPHOLIPID SYNDROME) ═══
  const acl = findTest(data, ['Anticardiolipin', 'aCL', 'Cardiolipin Antibody']);
  const ab2gp = findTest(data, ['Anti-Beta-2 Glycoprotein', 'Anti-B2GP1', 'Beta-2 Glycoprotein']);
  const lupusAnticoag = data.find(d => d.title.toLowerCase().includes('lupus anticoagulant') && d.value?.toLowerCase() === 'positive');

  if (hi(acl, 40) || (ab2gp && (ab2gp.side ? ab2gp.side === 'high' : ab2gp.value >= 20)) || lupusAnticoag) {
    const connected: string[] = [];
    if (acl) connected.push('Anticardiolipin');
    if (ab2gp) connected.push('Anti-Beta-2 Glycoprotein');
    if (lupusAnticoag) connected.push('Lupus Anticoagulant');
    const isPregnant = lifeStage === 'pregnancy';
    insights.push({
      title: isPregnant ? 'Positive APS antibodies during pregnancy — needs monitoring' : 'Antiphospholipid antibodies detected',
      emoji: isPregnant ? '🚨' : '⚠️',
      connectedTests: connected,
      explanation: `Antiphospholipid antibodies are associated with increased risk of blood clots${isPregnant ? ', miscarriage, and pregnancy complications' : ' and pregnancy complications'}. ${connected.length >= 3 ? 'Triple-positive APS (all three markers) carries the highest risk.' : 'These need to be confirmed with a repeat test 12 weeks later (2023 ACR/EULAR criteria).'}`,
      recommendation: isPregnant
        ? 'Contact your doctor immediately. Treatment with low-dose aspirin and heparin during pregnancy significantly reduces complications.'
        : 'Get confirmatory testing in 12 weeks. If confirmed, your doctor may recommend blood thinners, especially during pregnancy or surgery.',
      severity: isPregnant ? 'urgent' : 'attention',
    });
  }

  // ═══ CARDIOVASCULAR (WOMEN-SPECIFIC) ═══
  const lpa = findTest(data, ['Lp(a)', 'Lipoprotein(a)', 'Lipoprotein a']);
  const apoB = findTest(data, ['ApoB', 'Apolipoprotein B'], 'apoB');
  const homocysteine = findTest(data, ['Homocysteine']);

  if (lpa && lpaHigh(lpa.value, lpa.raw.unit)) {
    insights.push({
      title: 'High Lp(a) — an inherited cardiovascular risk factor',
      emoji: '❤️',
      connectedTests: ['Lp(a)', ...(crp && crp.value >= 2 ? ['hs-CRP'] : [])],
      explanation: `Your Lp(a) is ${shownValue(lpa.value, lpa.raw.unit ?? 'nmol/L')} (high risk from 125 nmol/L or 50 mg/dL). Lp(a) is largely genetic and doesn't respond well to diet or exercise. Levels tend to rise after menopause (about 27% higher in a large Danish study, Simony 2022).${crp && crp.value >= 2 ? ' Combined with your elevated hs-CRP, this compounds your cardiovascular risk.' : ''}`,
      recommendation: 'Discuss with your doctor. While Lp(a) itself is hard to lower, aggressively managing other risk factors (LDL, blood pressure, smoking) becomes even more important. New targeted therapies are in development.',
      severity: 'attention',
    });
  }

  if (hi(apoB, 100)) {
    if (!ldl || !hdl || ldl.value / hdl.value <= 3.5) { // Don't duplicate if cholesterol ratio already flagged
      insights.push({
        title: 'Elevated ApoB — a more precise cardiovascular marker',
        emoji: '❤️',
        connectedTests: ['ApoB', ...(ldl ? ['LDL Cholesterol'] : [])],
        explanation: `Your ApoB is ${apoB.shown} (European ESC/EAS 2019 goals: under 100 mg/dL (1.0 g/L), or under 80 or 65 mg/dL at higher heart risk). The 2026 ACC/AHA cholesterol guideline says ApoB reflects heart risk more accurately than LDL alone, especially when LDL looks normal, triglycerides are high or you have diabetes.`,
        recommendation: 'Discuss statin or other lipid-lowering therapy with your doctor. Lifestyle measures (Mediterranean diet, exercise, weight management) also help lower ApoB.',
        severity: 'attention',
      });
    }
  }

  if (hi(homocysteine, 15)) {
    insights.push({
      title: 'Elevated homocysteine — cardiovascular and neural tube risk',
      emoji: '🧪',
      connectedTests: ['Homocysteine', ...(vitB12 ? ['Vitamin B12'] : []), ...(folate ? ['Folate'] : [])],
      explanation: `Your homocysteine is ${shownValue(homocysteine.value, homocysteine.raw.unit || "μmol/L")} (${labRangeWords(homocysteine.side, homocysteine.raw.reference_range) || 'many labs give about 15 μmol/L as the upper limit'}). High homocysteine is linked with a higher risk of blood clots, heart disease and stroke.${lo(vitB12, 300) ? ' Your low B12 is likely contributing.' : ''}${lo(folate, 10) ? ' Low folate is also a factor.' : ''}${lifeStage === 'conception' || lifeStage === 'pregnancy' ? ' High homocysteine in pregnancy is linked with neural tube defects in the baby; folic acid lowers that risk.' : ''}`,
      recommendation: 'B12 and folate usually lower homocysteine; ask your doctor which you need. A recheck about 3 months after starting is an app reminder, not a guideline.',
      severity: lifeStage === 'pregnancy' || lifeStage === 'conception' ? 'urgent' : 'attention',
    });
  }

  // ═══ PROLACTIN + HAIR/FERTILITY ═══
  const prolactin = findTest(data, ['Prolactin'], 'prolactin');
  if (hi(prolactin, PROLACTIN_HIGH_NG_ML)) {
    insights.push({
      title: 'Elevated prolactin — may affect periods and hair',
      emoji: '💇',
      connectedTests: ['Prolactin'],
      explanation: `Your prolactin is ${prolactin.shown} (${labRangeWords(prolactin.side, prolactin.raw.reference_range) || 'many labs use an upper limit of about 25 ng/mL, about 530 mIU/L (Endocrine Society guideline)'}). High prolactin can suppress ovulation, cause irregular or absent periods, and sometimes a milky discharge from the nipples. Common causes include stress, medications, and rarely, a pituitary adenoma.`,
      recommendation: 'Discuss it with your doctor; a raised result is often repeated first, because stress, sleep and some medicines can lift it. Only clearly high levels point strongly to a pituitary cause (the Endocrine Society guideline names levels above about 250 ng/mL), and then a pituitary MRI may be ordered. Medications (cabergoline or bromocriptine) are very effective at normalizing prolactin.',
      severity: 'attention',
    });
  }

  // ═══ LIVER ENZYMES + CONTRACEPTION ═══
  const alt = findTest(data, ['ALT', 'Alanine Aminotransferase', 'SGPT'], 'alt');
  const ast = findTest(data, ['AST', 'Aspartate Aminotransferase', 'SGOT'], 'ast');
  if (twiceUpper(alt, 70) || twiceUpper(ast, 70)) {
    const hasContraceptionContext = data.some(d => d.data_type === 'medication' && d.title.toLowerCase().includes('contracepti'));
    if (hasContraceptionContext) {
      insights.push({
        title: 'Significantly elevated liver enzymes while on contraception',
        emoji: '⚠️',
        connectedTests: [...(alt ? ['ALT'] : []), ...(ast ? ['AST'] : [])],
        explanation: `Your liver enzymes are elevated beyond 2x the upper limit of normal. Combined oral contraceptives can affect liver function. This needs evaluation.`,
        recommendation: 'Contact your prescribing doctor. They may need to switch you to a progestin-only or non-hormonal method. Do not stop contraception abruptly without medical guidance.',
        severity: 'urgent',
      });
    }
  }

  // ═══ BILE ACIDS IN PREGNANCY (CHOLESTASIS) ═══
  const bileAcids = findTest(data, ['Bile Acids', 'Total Bile Acids', 'Serum Bile Acids']);
  if (bileAcids && bileAcids.value >= 10 && lifeStage === 'pregnancy') {
    insights.push({
      // RCOG GTG 43 (2022) Table 1: 19-39 mild, 40-99 moderate, 100 or more severe.
      title: bileAcids.value >= 100 ? 'Severe cholestasis of pregnancy — contact your doctor today'
        : bileAcids.value >= 40 ? 'Moderate cholestasis of pregnancy — contact your doctor today'
        : 'Elevated bile acids — possible intrahepatic cholestasis',
      emoji: bileAcids.value >= 40 ? '🚨' : '⚠️',
      connectedTests: ['Bile Acids', ...(alt ? ['ALT'] : []), ...(ast ? ['AST'] : [])],
      explanation: `Your bile acids are ${bileAcids.value} μmol/L. Together with itching, 10 or more is what US guidance (SMFM 2021) uses to diagnose intrahepatic cholestasis of pregnancy (ICP); UK guidance (RCOG 2022) uses 19. Only your doctor can diagnose it.${bileAcids.value >= 40 ? ' Values >=40 carry increased risk of adverse outcomes.' : ''}${bileAcids.value >= 100 ? ' Values >=100 are severe — birth is usually planned at 35-36 weeks.' : ''} ICP causes intense itching and can affect the baby.`,
      recommendation: bileAcids.value >= 40
        ? `Contact your doctor TODAY. ${PREGNANCY_NO_REACH_TODAY} You may need ursodeoxycholic acid (UDCA) treatment and increased fetal monitoring. Delivery timing will be discussed. ${ICP_MOVEMENTS_LINE}`
        // Research round 10: "monitored weekly from 32 weeks" removed (not in
        // SMFM 2021 or RCOG 2022 as a fixed rule; the doctor sets the checks).
        : `Discuss with your doctor at your next visit. UDCA medication can help with the itching. Your doctor or midwife will tell you how often to repeat the blood test. ${ICP_MOVEMENTS_LINE}`,
      severity: bileAcids.value >= 40 ? 'urgent' : 'attention',
    });
  }

  // Cholesterol ratio insight
  if (ldl && hdl) {
    const ratio = ldl.value / hdl.value;
    if (ratio > 3.5) {
      insights.push({
        title: 'Your cholesterol ratio needs attention',
        emoji: '❤️',
        connectedTests: ['LDL Cholesterol', 'HDL Cholesterol'],
        explanation: `Your LDL/HDL ratio is ${ratio.toFixed(1)} . This means your "bad" cholesterol is high compared with your "good" cholesterol. Doctors usually judge heart risk on LDL or non-HDL cholesterol together with your other risk factors rather than on this ratio.`,
        recommendation: 'Increase HDL: regular exercise (especially cardio), omega-3 fatty acids (fish, walnuts), olive oil. Reduce LDL: less saturated fat, more fiber, consider oat bran or psyllium.',
        severity: 'attention',
      });
    }
  }

  // HbA1c + Glucose together
  if (hba1c && hba1cPct !== null && hba1cPct > 5.7 && glucose && glucoseHigh) {
    const hba1cText = isHba1cIfcc(hba1c.value, hba1c.raw.unit) ? `${hba1c.value} mmol/mol, ${hba1cPct.toFixed(1)}%` : `${hba1cPct.toFixed(1)}%`;
    insights.push({
      title: 'Both blood sugar markers are elevated',
      emoji: '🍬',
      connectedTests: ['HbA1c', 'Glucose'],
      explanation: `Your HbA1c (${hba1cText}) and fasting glucose (${withUnit(glucose.value, glucose.raw.unit)}) are both above normal. The ADA counts an HbA1c from 5.7% as prediabetes (NICE in the UK from 6.0%). Together, they suggest your blood sugar runs higher than it should; your doctor can tell you what it means for you.${lifeStage === 'pregnancy' ? ' In pregnancy, tell your doctor or midwife about these results soon.' : ''}`,
      recommendation: lifeStage === 'pregnancy'
        ? 'You may need a glucose tolerance test (GTT). Gestational diabetes is manageable with diet, exercise, and sometimes medication.'
        : 'In a large trial (Diabetes Prevention Program), more activity and modest weight loss lowered the chance of prediabetes turning into type 2 diabetes. Ask your doctor what fits you, including whether a medicine such as metformin makes sense.',
      severity: 'attention',
    });
  }

  // ═══ THALASSEMIA SCREENING ═══
  const mcv = findTest(data, ['MCV', 'Mean Corpuscular Volume']);
  const mch = findTest(data, ['MCH', 'Mean Corpuscular Hemoglobin']);
  const hba2 = findTest(data, ['HbA2', 'Hemoglobin A2']);
  if (lo(mcv, 80) && lo(mch, 27)) {
    if (ferritin && !lo(ferritin, 30)) {
      insights.push({
        title: 'Small red blood cells with normal iron — possible thalassemia trait',
        emoji: '🩸',
        connectedTests: ['MCV', 'MCH', 'Ferritin', ...(hba2 ? ['HbA2'] : [])],
        explanation: `Your MCV (${mcv.value} fL) and MCH (${mch.value} pg) are low, but your iron stores are normal. This pattern is characteristic of thalassemia trait rather than iron deficiency.${hba2 && hba2.value > 3.5 ? ` Your HbA2 of ${hba2.value}% is in the range typical of beta-thalassemia trait.` : ' An HbA2 test can confirm this.'} Thalassemia trait is common and usually harmless, but important for family planning.`,
        // Round 11: 1 in 4 is the carrier rule for beta-thalassaemia (NHS
        // "Thalassaemia: carriers"); alpha traits follow other rules.
        recommendation: 'If you\'re planning a pregnancy, your partner should also be tested for thalassemia. If both partners carry beta-thalassemia trait, each pregnancy has a 1 in 4 chance of a baby with thalassemia major (NHS); for other trait types the chances differ, so ask about genetic counselling.',
        severity: 'neutral',
      });
    }
  }

  // Positive: everything looks good
  const allNormal = data.filter(d => d.data_type === 'lab_result').every(d => d.status === 'normal' || d.status === 'expected');
  if (allNormal && data.filter(d => d.data_type === 'lab_result').length >= 3 && insights.length === 0) {
    insights.push({
      title: 'Your results look well-balanced',
      emoji: '🌟',
      connectedTests: [],
      explanation: 'All your test results are within healthy ranges and we didn\'t find any concerning patterns across your results. Your body appears to be functioning well.',
      recommendation: 'Keep doing what you\'re doing! Regular checkups and maintaining healthy habits will help you stay on track.',
      severity: 'positive',
    });
  }

  // Say which of the results behind each insight her own lab puts outside
  // its range (the lab's range decides, see lo / hi above).
  for (const ins of insights) {
    const parts: string[] = [];
    for (const name of ins.connectedTests) {
      const r = data.find(d => d.data_type === 'lab_result' && d.title.toLowerCase().includes(name.toLowerCase()) && labNumber(d.value) !== null);
      if (!r) continue;
      const words = labRangeWords(labSide(r), r.reference_range);
      if (words) parts.push(`${name} ${shownValue(labNumber(r.value) as number, r.unit)} is ${words}`);
    }
    if (parts.length) ins.labRange = `Outside your lab's range: ${parts.join('; ')}.`;
  }

  return insights;
}

const severityStyles = {
  positive: { bg: 'bg-muted/60', border: 'border-border', badge: 'bg-muted/60 text-muted-foreground' },
  neutral: { bg: 'bg-primary/5', border: 'border-primary/20', badge: 'bg-primary/5 text-primary' },
  attention: { bg: 'bg-destructive/5', border: 'border-destructive/20', badge: 'bg-destructive/5 text-destructive' },
  urgent: { bg: 'bg-destructive/10', border: 'border-destructive/30', badge: 'bg-destructive/10 text-destructive' },
};

export default function PersonalizedInsights({ medicalData, lifeStage }: PersonalizedInsightsProps) {
  const insights = useMemo(() => generateCrossInsights(medicalData, lifeStage), [medicalData, lifeStage]);

  if (insights.length === 0) return null;

  return (
    <div className="space-y-4">
      <h3 className="text-sm font-medium flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-primary" />
        Personalized Health Insights
      </h3>
      <p className="text-xs text-muted-foreground -mt-2">
        We cross-referenced your test results to find patterns that matter for your health.
      </p>

      <div className="space-y-3">
        {insights.map((insight, idx) => {
          const styles = severityStyles[insight.severity];
          return (
            <Card key={idx} className={`overflow-hidden border ${styles.border}`}>
              <CardContent className={`p-4 ${styles.bg}`}>
                <div className="flex items-start gap-3">
                  <span className="text-2xl flex-shrink-0">{insight.emoji}</span>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-medium mb-1.5">{insight.title}</h4>

                    {insight.connectedTests.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap mb-2.5">
                        <Link2 className="h-3 w-3 text-muted-foreground" />
                        {insight.connectedTests.map((test, i) => (
                          <Badge key={i} variant="outline" className={`text-[10px] px-1.5 py-0 ${styles.badge} border-0`}>
                            {test}
                          </Badge>
                        ))}
                      </div>
                    )}

                    <p className="text-sm text-foreground/80 leading-relaxed mb-3">
                      {insight.explanation}
                      {insight.labRange && <span className="block mt-1 text-foreground/70">{insight.labRange}</span>}
                    </p>

                    <div className="bg-white/60 dark:bg-white/5 rounded-lg px-3 py-2.5 border border-border/30">
                      <p className="label-mono mb-1">What you can do</p>
                      <p className="text-xs text-foreground/70 leading-relaxed">{insight.recommendation}</p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="text-[10px] text-muted-foreground italic px-1">
        These insights combine multiple results to spot patterns. They are educational, not diagnostic — always consult your healthcare provider for personalized medical advice.
      </p>
    </div>
  );
}
