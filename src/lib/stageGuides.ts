// Short, sourced answers to questions the coverage audit found only partly
// answered (docs/stage-coverage.md). Pure data, rendered by GuideCard and
// MethodComparisonCard; unit-tested for shape and stage placement.
//
// Rules: plain language, no brand names, no doses beyond what the source
// states, "ask your pharmacist / doctor" wherever a choice depends on her.

export interface GuideSection { heading?: string; points: string[] }
export interface Guide {
  id: string;
  title: string;
  stages: string[];
  intro: string;
  sections: GuideSection[];
  /** Calm "see a doctor if" line, shown highlighted. */
  seeDoctor?: string;
  source: string;
}

export const GUIDES: Guide[] = [
  {
    // Swiss practice: IENK "Notfallkontrazeption bei hormoneller Verhütung"
    // (8.2026) and IENK recommendations (May 2026), ienk.ch, as in
    // lib/missedPill.ts; timings: levonorgestrel up to 72 h, ulipristal up
    // to 120 h, copper IUD up to 5 days (FSRH Emergency Contraception
    // guideline 2017, amended April 2026; timings unchanged; Swiss leaflets).
    id: 'emergency-contraception',
    title: 'Emergency contraception',
    stages: ['menstrual-cycle', 'contraception'],
    intro: 'After sex without contraception, a condom that slipped or tore, or a contraception mistake. The sooner, the better.',
    sections: [
      {
        heading: 'Emergency pill, from a pharmacy',
        points: [
          'In Switzerland you get it at a pharmacy without a prescription, after a short, confidential talk with the pharmacist. Young people can get it too.',
          'There are two types: one works up to 3 days (72 hours) after sex, the other up to 5 days (120 hours). The pharmacist helps you choose.',
          'Tell the pharmacist about any medicines you take, your weight and whether you use hormonal contraception: for some people a different type or dose works better.',
          'If you use the pill, ring or patch, the pharmacist usually gives the 3-day type; after the 5-day type you pause your method for 5 days and use condoms.',
        ],
      },
      {
        heading: 'Copper coil (IUD)',
        points: [
          'Fitted by a gynaecologist up to 5 days after sex, it is the most effective emergency contraception, and it then keeps working as contraception.',
        ],
      },
      {
        heading: 'Afterwards',
        points: [
          'Do a pregnancy test 3 weeks after the sex, or if your next period is more than 7 days late or unusually light.',
          'Emergency contraception does not protect against sexually transmitted infections. A sexual health centre can test you and advise, often free or at low cost (sexuelle-gesundheit.ch / sante-sexuelle.ch).',
        ],
      },
    ],
    source: 'Swiss pharmacists\' guidance (IENK, August 2026, ienk.ch) and the FSRH emergency contraception guideline.',
  },
  {
    // NICE NG23 Menopause (last updated 15 Apr 2026; recs used here unchanged); The Menopause Society 2023
    // nonhormone therapy position statement (pmid 37252752): recommended
    // for hot flushes = CBT, clinical hypnosis, SSRIs/SNRIs, gabapentin,
    // fezolinetant (Level I), weight loss (Levels II-III); NOT recommended
    // (evidence too limited) = paced breathing, supplements / herbal
    // remedies, cooling techniques, avoiding triggers, exercise, yoga.
    // Citation audit 2026-12-10: the everyday section said these "help many
    // women"; it now says they make a flush easier to live with but are not
    // shown to make flushes less frequent, as the statement says.
    id: 'menopause-non-hormonal',
    title: 'Help for hot flushes and sleep without hormones',
    stages: ['menopause', 'post-menopause'],
    intro: 'HRT is the most effective treatment for hot flushes, but not the only option. These have the best evidence if you cannot or do not want to take hormones.',
    sections: [
      {
        heading: 'With good evidence',
        points: [
          'Cognitive behavioural therapy (CBT) for menopause: helps hot flushes bother you less, and helps sleep and low mood. Available as a short course, also online or as a self-help book.',
          'Clinical hypnosis, with a trained therapist, can reduce hot flushes.',
          'Prescription medicines without hormones: some antidepressants and newer non-hormonal medicines can reduce hot flushes. Ask your doctor whether one suits you.',
        ],
      },
      {
        heading: 'Everyday things',
        points: [
          'Layers you can take off, a fan by the bed, a cooler bedroom can make a flush easier to get through, though studies have not shown that cooling makes flushes less frequent.',
          'Some women notice their own triggers, often alcohol, caffeine, spicy food, hot drinks or stress. Avoiding them is worth a try, but studies have not shown that it reduces hot flushes.',
          'Losing weight, if you are overweight, may reduce hot flushes. Stopping smoking is good for your heart and bones.',
          'Regular exercise helps sleep, mood, heart and bones, even though it does not reliably reduce hot flushes.',
        ],
      },
      {
        heading: 'Be careful with',
        points: [
          'Herbal remedies (for example black cohosh, red clover, soy isoflavones): the evidence is mixed, products vary, and some interact with medicines. St John\'s wort interacts with many medicines. Ask your pharmacist first.',
        ],
      },
    ],
    source: 'NICE guideline NG23 (Menopause, updated 2026) and The Menopause Society 2023 statement on non-hormone therapy.',
  },
  {
    // NICE NG23 (vaginal oestrogen: low dose, can be used long term, with
    // or without HRT; moisturisers / lubricants); NICE NG210 (pelvic floor
    // muscle training for at least 3 months). Swiss: physiotherapy on a
    // doctor's prescription is paid by basic insurance (KLV Art. 5).
    id: 'vaginal-pelvic',
    title: 'Vaginal dryness, sex and the pelvic floor',
    stages: ['menopause', 'post-menopause'],
    intro: 'Lower oestrogen can make the vagina and the area around the bladder drier and thinner. It is very common, does not go away by itself, and is easy to treat.',
    sections: [
      {
        heading: 'Signs',
        points: [
          'Dryness, itching or burning, pain during sex, needing to pee more often or urgently, repeated bladder infections.',
        ],
      },
      {
        heading: 'What helps',
        points: [
          'Vaginal moisturisers (used regularly) and lubricants (for sex), without hormones, from a pharmacy.',
          'Low-dose vaginal oestrogen (cream, tablet or ring): it works locally, very little reaches the rest of the body, it can be used for as long as you need, and alongside HRT. If you have had breast cancer, talk to your specialist first.',
          'It can take a few weeks to work, and symptoms usually come back if you stop.',
        ],
      },
      {
        heading: 'Pelvic floor',
        points: [
          'Pelvic floor exercises help with leaking when you cough, sneeze or exercise: squeeze and lift as if stopping wind and pee, hold, then relax fully; a few times a day for at least 3 months.',
          'A physiotherapist specialised in the pelvic floor can check you do them right. In Switzerland basic insurance pays for physiotherapy prescribed by your doctor.',
        ],
      },
    ],
    seeDoctor: 'See your doctor for any bleeding after menopause, or if pain, itching or bladder symptoms do not get better.',
    source: 'NICE guidelines NG23 (Menopause) and NG210 (Pelvic floor dysfunction); KLV Art. 5 for physiotherapy.',
  },
  {
    // NHS "Starting periods" and "Periods"; ACOG Committee Opinion 651
    // (menstruation in girls and adolescents as a vital sign: cycles 21-45
    // days in the first years, periods up to 7 days). Citation audit
    // 2026-12-10: NHS gives the first period as "usually between age 8 and
    // 17", average about 12 (the card said 10 to 16). See-a-doctor age
    // (founder decision 2026-12-11, was 16): NHS and ACOG say 15, or 13 if
    // there are no other signs of puberty such as breast development
    // (.planning/CITATIONS_2026-12-10.md row 45).
    // QA 2026-12-22 (docs/qa-2026-12-22-first-periods.md): 90 days between
    // periods needs a check even once and also while cycles are still
    // irregular (ACOG CO 651 Box 3; Paediatrica 2017), plus <21/>45 days,
    // bleeding-disorder signs (NICE NG88 1.2.7) and safe painkiller use
    // for under-16s (NHS: no aspirin under 16; ACOG CO 760 NSAID timing).
    id: 'first-periods-normal',
    title: 'What is normal in the first years',
    stages: ['pre-menstrual'],
    intro: 'Periods often take a year or two to settle into a pattern. That is normal.',
    sections: [
      {
        points: [
          'The first period usually comes between 8 and 17, at about 12 on average, often about 2 years after breasts start to grow.',
          'In the first years, the time from one period to the next can be anywhere from about 3 to 6 weeks (21 to 45 days), and can change from month to month.',
          'A period usually lasts 2 to 7 days. It can look like a lot, but it is usually only a few tablespoons of blood.',
          'Some pain or cramps on the first days is common: a hot water bottle, moving around and a painkiller such as ibuprofen or paracetamol can help. Ibuprofen works best started early, when your period starts, and taken with food. Do not take ibuprofen if you are being sick or have diarrhoea, or if it has made your asthma worse before.',
          'Ask a parent before you take a medicine. Take only the dose on the pack for your age (and weight, if the pack says so). If the pack says it is not for your age, do not take it; ask a pharmacist. Do not take two medicines with the same ingredient at once (some cold and flu medicines also contain paracetamol). Do not take aspirin (acetylsalicylic acid, ASS) if you are under 16.',
        ],
      },
    ],
    seeDoctor: 'See a doctor if your periods have not started by 15, or by 13 if there are no other signs of puberty such as breast development, or 3 years after your breasts started to grow; if periods come more often than every 21 days or more than 45 days apart; if there are more than 3 months (90 days) between two periods, even once; if your periods were regular and then become very irregular; if a period lasts more than 7 days; if you soak a pad every 1 to 2 hours; if your periods are heavy and you bruise or bleed easily, or someone in your family has a bleeding disorder; or if pain stops you going to school even with painkillers.',
    source: 'NHS (Starting periods, Periods, Period pain, Aspirin, Paracetamol for children), the American College of Obstetricians and Gynecologists (Committee Opinions 651 and 760), pädiatrie schweiz (Paediatrica 2017) and NICE NG88.',
  },
];

export function guidesFor(stage: string): Guide[] {
  return GUIDES.filter(g => g.stages.includes(stage));
}

// ── Contraception methods compared ───────────────────────────────────
// Effectiveness "with typical use" as NHS Contraception guide states it
// (from Trussell's figures, used by WHO / FSRH). Citation audit 2026-12-10
// against nhs.uk "How well it works at preventing pregnancy": natural family
// planning typical use is 76% (the 91-99% range is perfect use), and for
// diaphragms and caps the NHS gives typical use as unknown (92-96% perfect
// use, estimate); the table had 76-88% and 71-88%.

export interface Method {
  name: string;
  typical: string; // "More than 99%"
  thinkAbout: string; // how often she has to act
  hormones: 'Yes' | 'No' | 'Progestogen only';
  note?: string;
}

export const METHODS: Method[] = [
  { name: 'Implant', typical: 'More than 99%', thinkAbout: 'Every 3 years', hormones: 'Progestogen only' },
  { name: 'Hormonal coil (IUS)', typical: 'More than 99%', thinkAbout: 'Every 3 to 8 years, depending on type', hormones: 'Progestogen only' },
  { name: 'Copper coil (IUD)', typical: 'More than 99%', thinkAbout: 'Every 5 to 10 years', hormones: 'No', note: 'Periods can get heavier or more painful' },
  { name: 'Injection', typical: '94%', thinkAbout: 'Every 8 to 13 weeks', hormones: 'Progestogen only' },
  { name: 'Combined pill', typical: '91%', thinkAbout: 'Every day', hormones: 'Yes' },
  { name: 'Mini pill (progestogen-only)', typical: '91%', thinkAbout: 'Every day, at about the same time', hormones: 'Progestogen only' },
  { name: 'Vaginal ring', typical: '91%', thinkAbout: 'Every month', hormones: 'Yes' },
  { name: 'Patch', typical: '91%', thinkAbout: 'Every week', hormones: 'Yes' },
  { name: 'Condom', typical: '82%', thinkAbout: 'Every time you have sex', hormones: 'No', note: 'The only method that also protects against sexually transmitted infections' },
  { name: 'Internal (female) condom', typical: '79%', thinkAbout: 'Every time you have sex', hormones: 'No', note: 'Also protects against sexually transmitted infections' },
  { name: 'Diaphragm or cap', typical: 'Not known', thinkAbout: 'Every time you have sex, with spermicide', hormones: 'No', note: 'With perfect use 92 to 96% (NHS estimate); no typical-use figure' },
  { name: 'Natural family planning', typical: '76%', thinkAbout: 'Every day (temperature, mucus, dates)', hormones: 'No', note: 'Needs teaching to use well' },
];
