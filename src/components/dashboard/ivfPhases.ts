import { IVF_MISSED_DOSE_LINE, IVF_OHSS_TIP } from '@/lib/ivfRedFlags';
import { IVF_LIFESTYLE_TIP } from '@/lib/ivfLifestyle';

// IVF cycle phases, kept apart from IVFTracker so the Home hero
// (IVFTimelineHero) can read them without loading the whole tracker.
export const IVF_PHASES = [
  { key: 'prep', label: 'Preparation', duration: '2–4 weeks', icon: '💊', description: 'Birth control or estrogen priming to synchronize your cycle', tips: ['Take medications on time', IVF_LIFESTYLE_TIP, 'Start folic acid (or a pregnancy vitamin with it); ask your clinic before other supplements'] },
  { key: 'stimulation', label: 'Ovarian Stimulation', duration: '8–14 days', icon: '💉', description: 'Hormone injections to stimulate multiple egg growth', tips: ['Keep injection times consistent', IVF_MISSED_DOSE_LINE, 'Drink to thirst, about 1.5–2 L a day', 'Avoid intense exercise', 'Go to all your monitoring visits', IVF_OHSS_TIP] },
  { key: 'trigger', label: 'Trigger Shot', duration: '1 day', icon: '⏰', description: 'Precisely timed injection to mature eggs before retrieval', tips: ['Timing is critical — follow exact schedule', 'Set multiple alarms', 'If you miss the time or are not sure the full dose went in, call your clinic straight away, also at night', 'Arrange transport for retrieval day'] },
  { key: 'retrieval', label: 'Egg Retrieval', duration: '1 day', icon: '🥚', description: 'Eggs collected under light sedation (15–20 min procedure)', tips: ['Follow your clinic\'s fasting instructions', 'Wear comfortable clothing', 'Rest for 1–2 days after', 'Mild cramping and bloating is common', IVF_OHSS_TIP] },
  { key: 'fertilization', label: 'Fertilization & Culture', duration: '3–6 days', icon: '🔬', description: 'Eggs fertilized and embryos monitored in the lab', tips: ['The clinic will update you on embryo progress', 'Try to stay busy and distracted', 'Day 3 or Day 5 transfer will be decided', IVF_OHSS_TIP] },
  { key: 'transfer', label: 'Embryo Transfer', duration: '1 day', icon: '🌱', description: 'Usually one embryo placed into the uterus (one embryo lowers the risk of twins)', tips: ['Full bladder may be needed', 'Usually feels like a smear test; no sedation needed', 'Rest the day of transfer', 'Start progesterone support as directed'] },
  { key: 'tww', label: 'Two-Week Wait (TWW)', duration: '10–14 days', icon: '🤞', description: 'Waiting period before pregnancy test (beta HCG)', tips: ['Avoid home pregnancy tests before beta day', 'Continue all medications', 'Gentle walking is fine', 'Be kind to yourself — this is the hardest part'] },
  { key: 'beta', label: 'Beta HCG Test', duration: '1 day', icon: '🩸', description: 'Blood test to confirm pregnancy', tips: ['Results usually same day', 'If positive, the clinic usually repeats it after about 2 days to check it is rising', 'If negative, discuss next steps with your doctor'] },
];
