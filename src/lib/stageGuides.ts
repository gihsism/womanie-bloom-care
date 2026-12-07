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
    // Swiss practice: IENK / pharmaSuisse (sexuelle-gesundheit.ch), as in
    // lib/missedPill.ts; timings: levonorgestrel up to 72 h, ulipristal up
    // to 120 h, copper IUD up to 5 days (FSRH Emergency Contraception
    // guideline 2017, amended 2023; Swiss leaflets).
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
    source: 'Swiss pharmacists\' guidance (IENK / pharmaSuisse, sexuelle-gesundheit.ch) and the FSRH emergency contraception guideline.',
  },
  {
    // NICE NG23 Menopause (2024 update); The Menopause Society 2023
    // nonhormone therapy position statement (CBT and clinical hypnosis
    // recommended for hot flushes; supplements, paced breathing and
    // exercise not shown to reduce them).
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
        heading: 'Everyday things that help many women',
        points: [
          'Layers you can take off, a fan by the bed, a cooler bedroom.',
          'Notice your own triggers: often alcohol, caffeine, spicy food, hot drinks, stress.',
          'Stopping smoking and a healthy weight can make hot flushes less frequent.',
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
    source: 'NICE guideline NG23 (Menopause, 2024) and The Menopause Society 2023 statement on non-hormone therapy.',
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
    // days in the first years, periods up to 7 days).
    id: 'first-periods-normal',
    title: 'What is normal in the first years',
    stages: ['pre-menstrual'],
    intro: 'Periods often take a year or two to settle into a pattern. That is normal.',
    sections: [
      {
        points: [
          'The first period usually comes between 10 and 16, often about 2 years after breasts start to grow.',
          'In the first years, the time from one period to the next can be anywhere from about 3 to 6 weeks (21 to 45 days), and can change from month to month.',
          'A period usually lasts 2 to 7 days. It can look like a lot, but it is usually only a few tablespoons of blood.',
          'Some pain or cramps on the first days is common: a hot water bottle, moving around and a painkiller such as ibuprofen or paracetamol (as on the pack) can help.',
        ],
      },
    ],
    seeDoctor: 'See a doctor if your periods have not started by 16, if you soak a pad every 1 to 2 hours, if a period lasts more than 7 days, if pain stops you going to school even with painkillers, or if periods stop for more than 3 months after they had started coming regularly.',
    source: 'NHS (Starting periods, Periods) and the American College of Obstetricians and Gynecologists (Committee Opinion 651).',
  },
];

export function guidesFor(stage: string): Guide[] {
  return GUIDES.filter(g => g.stages.includes(stage));
}

// ── Contraception methods compared ───────────────────────────────────
// Effectiveness "with typical use" as NHS Contraception guide states it
// (from Trussell's figures, used by WHO / FSRH).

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
  { name: 'Diaphragm or cap', typical: '71 to 88%', thinkAbout: 'Every time you have sex, with spermicide', hormones: 'No' },
  { name: 'Natural family planning', typical: '76 to 88%', thinkAbout: 'Every day (temperature, mucus, dates)', hormones: 'No', note: 'Needs teaching to use well' },
];
