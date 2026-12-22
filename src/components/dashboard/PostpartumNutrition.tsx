import { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Apple, Info } from 'lucide-react';

// Postpartum nutrition reference card. Curated, evidence-based,
// non-prescriptive. The numbers are the standard recommendations
// you'd hear at a 6-week visit; we surface them in one place so
// the new mom doesn't have to dig through ten browser tabs.
//
// Adapts the headline guidance to weeks-postpartum:
//   weeks 0-6:   recovery + iron replenishment focus
//   weeks 6-26:  sustained recovery + breastfeeding (where applicable)
//   weeks 26+:   maintenance, attention to depletion (B12, D, calcium)

interface PostpartumNutritionProps {
  weeksPostpartum: number;
}

interface NutrientTip {
  key: string;
  label: string;
  amount: string;
  rationale: string;
  food: string;
}

const NUTRIENTS_EARLY: NutrientTip[] = [
  {
    key: 'iron',
    label: 'Iron',
    amount: 'Iron-rich food; a blood test if you bled heavily',
    rationale: 'Blood loss at the birth can lower your iron stores — tiredness that feels like "just baby tired" can be low iron. Ask your doctor whether to check it.',
    food: 'Red meat, lentils, spinach, fortified cereals; pair with vitamin C for absorption.',
  },
  {
    key: 'protein',
    label: 'Protein',
    amount: 'A protein food at every meal',
    rationale: 'Tissue repair and steady energy. While breastfeeding you need a little more protein than usual (European Food Safety Authority: about 19 g extra a day in the first 6 months).',
    food: 'Eggs, fish, legumes, yogurt, chicken; aim for a fist-sized portion at every meal.',
  },
  {
    key: 'hydration',
    label: 'Fluids',
    amount: 'At least 2 L of drinks a day while breastfeeding (Swiss BLV)',
    rationale: 'Easy to under-drink with hands full of baby; too little shows up as headache or constipation. No drink has been shown to increase milk supply (BLV).',
    food: 'Water, herbal tea, broth; keep a bottle within arm\'s reach wherever you feed.',
  },
];

const NUTRIENTS_SUSTAINED: NutrientTip[] = [
  {
    key: 'vit-d',
    label: 'Vitamin D',
    amount: '600 IU/day (also when breastfeeding)',
    rationale: 'Swiss recommendation (BLV) for adults, including breastfeeding mothers. Your baby gets separate vitamin D drops: in Switzerland 400 IU a day in the first year for every baby, breastfed or not (Federal Commission for Nutrition, 2016); ask your paediatrician.',
    // SGE/BLV: "Vitamin D Tropfen werden empfohlen (nach Rücksprache mit dem Arzt / der Ärztin)".
    food: 'Fatty fish, fortified milk; food alone rarely covers it; ask your doctor or pharmacist whether you need a supplement.',
  },
  {
    key: 'omega-3',
    label: 'Omega-3 (DHA)',
    amount: 'Oily fish regularly if breastfeeding',
    rationale: 'DHA passes into breast milk (European Food Safety Authority: about 100–200 mg extra DHA a day while breastfeeding). Swiss advice (BLV): oily fish, walnuts and rapeseed oil.',
    food: 'Salmon, sardines, walnuts, flax; algae-based DHA supplement if vegetarian.',
  },
  {
    key: 'b12',
    label: 'Vitamin B12',
    amount: 'From food; a supplement if vegan',
    rationale: 'Needed for blood and nerves, yours and your baby\'s. Slightly higher need while breastfeeding. A vegan diet needs a B12 supplement.',
    food: 'Animal products, fortified nutritional yeast, fortified cereals.',
  },
  {
    key: 'calcium',
    label: 'Calcium',
    amount: 'About 950 mg/day, no extra while breastfeeding',
    rationale: 'Bone density can dip during breastfeeding and usually recovers afterwards; the Swiss reference amount (BLV) is the same as for other women. Pair with vitamin D for absorption.',
    food: 'Dairy, leafy greens, fortified plant milks, sardines with bones, tofu set with calcium.',
  },
];

const NUTRIENTS_LATER: NutrientTip[] = [
  {
    key: 'iron-check',
    label: 'Iron (recheck)',
    amount: 'Ferritin recheck if still tired',
    rationale: 'After heavy blood loss, iron stores can take months to refill. Worth a blood test if your energy hasn\'t come back.',
    food: 'Same sources as early postpartum.',
  },
  {
    key: 'b-vitamins',
    label: 'B vitamins',
    amount: 'Continue prenatal or B-complex',
    rationale: 'Some doctors suggest continuing a prenatal vitamin while breastfeeding; ask yours whether you need it.',
    food: 'Whole grains, eggs, leafy greens, meat.',
  },
  {
    key: 'fiber',
    label: 'Fiber',
    amount: '25–30 g/day',
    rationale: 'Postpartum constipation is common (pelvic floor + dehydration + iron supplements). Worth optimising once recovery is past acute phase.',
    food: 'Whole grains, beans, fruit, vegetables; stay hydrated alongside.',
  },
];

export default function PostpartumNutrition({ weeksPostpartum }: PostpartumNutritionProps) {
  const { headline, tips } = useMemo(() => {
    if (weeksPostpartum <= 6) {
      return {
        headline: 'Early recovery focus — iron, protein, fluids.',
        tips: NUTRIENTS_EARLY,
      };
    }
    if (weeksPostpartum <= 26) {
      return {
        headline: 'Sustained recovery — vitamin D, omega-3, B12, calcium.',
        tips: NUTRIENTS_SUSTAINED,
      };
    }
    return {
      headline: 'Six months and beyond — recheck stores, fill any gaps.',
      tips: NUTRIENTS_LATER,
    };
  }, [weeksPostpartum]);

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 mb-2">
        <Apple className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Postpartum nutrition</h3>
      </div>
      <p className="text-xs text-muted-foreground mb-3">{headline}</p>

      <ul className="space-y-3">
        {tips.map(t => (
          <li key={t.key} className="text-xs">
            <div className="flex flex-wrap items-baseline gap-x-2 mb-0.5">
              <span className="font-medium text-foreground/90">{t.label}</span>
              <span className="text-muted-foreground">— {t.amount}</span>
            </div>
            <p className="text-muted-foreground leading-snug">{t.rationale}</p>
            <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
              <span className="font-medium">Food:</span> {t.food}
            </p>
          </li>
        ))}
      </ul>

      <p className="text-[10px] text-muted-foreground mt-3 flex items-start gap-1.5 leading-relaxed">
        <Info className="h-3 w-3 mt-0.5 flex-shrink-0" />
        General guidance, not medical advice. If you're vegan, vegetarian, recovering from
        heavy bleeding, or have a thyroid / autoimmune condition, talk to your provider about
        a tailored plan.
      </p>
    </Card>
  );
}
