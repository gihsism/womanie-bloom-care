import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { useAuth } from '@/contexts/AuthContext';
import {
  Flower2,
  BookOpen,
  Heart,
  Sparkles,
  Shield,
  Apple,
  Moon,
  Sun,
  ChevronRight,
  CheckCircle2,
  Lightbulb,
  Activity,
} from 'lucide-react';
import { pushAccountData, useAccountDataVersion } from '@/lib/account-data';
import { With144 } from '@/components/HelpNumbers';
import {
  FIRST_PERIODS_144, FIRST_PERIODS_144_BUTTON, FIRST_PERIODS_144_HEADING, FIRST_PERIODS_144_REMINDER, FIRST_PERIODS_NOW, FIRST_PERIODS_TODAY, FIRST_PERIODS_SEE_DOCTOR,
  TAMPON_TIPS, TALK_TO_SOMEONE, YOUNG_DATA_PRIVACY,
} from '@/lib/firstPeriods';

const bodyChangesData = [
  { title: 'Breast Development', icon: '🌸', description: 'One of the first signs of puberty. Totally normal for one side to grow faster.', ageRange: '8–13 years' },
  { title: 'Growth Spurt', icon: '📏', description: 'You may grow several centimetres quickly. Your body needs extra nutrition and sleep.', ageRange: '9–14 years' },
  { title: 'Body Hair', icon: '🌿', description: 'Hair appears under arms and in the pubic area. This is natural and healthy.', ageRange: '9–14 years' },
  { title: 'Skin Changes', icon: '✨', description: 'Oily skin and acne may appear due to hormones. A gentle skincare routine helps.', ageRange: '10–14 years' },
  { title: 'Mood Changes', icon: '🎭', description: 'Feeling emotional is normal — hormones are changing. Talking to someone helps. If you feel down most days, see "Someone to talk to" below.', ageRange: '10–14 years' },
  { title: 'Vaginal Discharge', icon: '💧', description: 'White or clear discharge is normal and often starts some time before your first period.', ageRange: '10–14 years' },
];

const wellnessTips = [
  { icon: Apple, title: 'Nutrition', tip: 'Eat iron-rich foods like leafy greens, lean meat, and beans to prepare your body.', color: 'text-primary' },
  { icon: Moon, title: 'Sleep', tip: 'Aim for 9–12 hours of sleep up to age 12 and 8–10 hours as a teenager. Your body is growing and needs plenty of rest.', color: 'text-indigo-500' },
  { icon: Activity, title: 'Exercise', tip: 'Stay active with activities you enjoy — dance, swimming, cycling, or yoga.', color: 'text-primary' },
  { icon: Heart, title: 'Emotional Health', tip: 'Journaling and talking to trusted friends or family can help with big emotions.', color: 'text-pink-500' },
  { icon: Shield, title: 'Hygiene', tip: 'Use gentle unscented products. Learn about period products so you feel prepared.', color: 'text-blue-500' },
  { icon: Sun, title: 'Self-Care', tip: 'Take time for things that make you happy. Your mental health matters just as much.', color: 'text-primary' },
];

const periodPrepChecklist = [
  { id: 1, label: 'I know what a period is and why it happens', emoji: '📚' },
  { id: 2, label: 'I have period products ready (pads or liners)', emoji: '🎒' },
  { id: 3, label: 'I have a trusted adult I can talk to', emoji: '💬' },
  { id: 4, label: 'I know period cramps are normal', emoji: '💪' },
  { id: 5, label: 'I know periods are nothing to be embarrassed about', emoji: '🌟' },
  { id: 6, label: 'I have a small pouch/kit for school', emoji: '👛' },
];

const funFacts = [
  "Your first period is called 'menarche' (say: meh-NAR-kee).",
  'Most girls get their first period at about 12 or 13, and 98 out of 100 have had it by 15 (ACOG).',
  'In the first years, periods usually last up to 7 days and come every 21–45 days, and they are often irregular at first (ACOG).',
  'The uterus is about the size of your fist!',
  'Exercise can actually help reduce cramps when you get your period.',
  "Everyone's cycle is different - there is no wrong way.",
];

const lsKey = (userId: string, key: string) => `pre-menstrual:${userId}:${key}`;

function readLS<T>(userId: string, key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(lsKey(userId, key));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLS(userId: string, key: string, value: unknown) {
  try {
    localStorage.setItem(lsKey(userId, key), JSON.stringify(value));
    pushAccountData(userId, lsKey(userId, key));
  } catch {
    // Quota / private mode — silently ignore.
  }
}

export default function PreMenstrualDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id;
  const [checkedItems, setCheckedItems] = useState<Set<number>>(new Set());
  const [activeSection, setActiveSection] = useState<string | null>('changes');
  const [currentFactIndex, setCurrentFactIndex] = useState(0);

  // Persist readiness checklist + fact carousel position so they survive a refresh.
  const accountVersion = useAccountDataVersion(userId ? [lsKey(userId, 'checkedItems')] : []);
  useEffect(() => {
    if (!userId) return;
    setCheckedItems(new Set(readLS<number[]>(userId, 'checkedItems', [])));
    setCurrentFactIndex(readLS<number>(userId, 'factIndex', 0));
  }, [userId, accountVersion]);

  useEffect(() => {
    if (!userId) return;
    writeLS(userId, 'checkedItems', Array.from(checkedItems));
  }, [userId, checkedItems]);

  useEffect(() => {
    if (!userId) return;
    writeLS(userId, 'factIndex', currentFactIndex);
  }, [userId, currentFactIndex]);

  const toggleCheck = (id: number) => {
    setCheckedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const readinessPercent = Math.round((checkedItems.size / periodPrepChecklist.length) * 100);

  return (
    <div className="space-y-5">
      {/* Welcome Card */}
      <Card className="p-5 bg-gradient-to-br from-pink-50 via-purple-50 to-indigo-50 dark:from-pink-950/30 dark:via-purple-950/30 dark:to-indigo-950/30 border-pink-200/50 dark:border-pink-800/30">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-pink-100 dark:bg-pink-900/40 flex items-center justify-center flex-shrink-0">
            <Flower2 className="h-6 w-6 text-pink-500" />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-bold mb-1">What is happening in your body</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Your body is getting ready for an amazing change. Here you'll learn what to expect, 
              how to feel prepared, and why everything you're experiencing is perfectly normal.
            </p>
          </div>
        </div>
      </Card>

      {/* Fun Fact Card */}
      <Card className="p-4 border-primary/20 bg-primary/5">
        <div className="flex items-start gap-3">
          <Lightbulb className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-xs font-semibold text-primary uppercase tracking-wide mb-1">Did you know?</p>
            <p className="text-sm">{funFacts[currentFactIndex]}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-xs h-7 px-2"
            onClick={() => setCurrentFactIndex((currentFactIndex + 1) % funFacts.length)}
          >
            Next →
          </Button>
        </div>
      </Card>

      {/* "What if it happens today?" walk-through. Designed for the
          moment a young user actually needs it — discreet, calm,
          step-by-step. Always rendered (not behind a section toggle)
          so it's the first thing they find. */}
      <Card className="p-4 border-pink-200/60 dark:border-pink-800/30 bg-gradient-to-br from-pink-50/60 to-purple-50/30 dark:from-pink-950/20 dark:to-purple-950/10">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-9 h-9 rounded-xl bg-pink-100 dark:bg-pink-900/40 flex items-center justify-center flex-shrink-0">
            <Flower2 className="h-4 w-4 text-pink-500" />
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-bold">If your period starts today — here's what to do</h3>
            <p className="text-[0.6875rem] text-muted-foreground">
              You've got this. Take it one step at a time.
            </p>
          </div>
        </div>
        <ol className="space-y-2.5">
          {[
            {
              num: 1,
              title: 'Breathe — this is normal',
              detail: 'Periods happen to about half of all people. Nothing is wrong with you. The brown or red color is just your body doing what it\'s built to do.',
            },
            {
              num: 2,
              title: 'Get to a bathroom when you can',
              detail: 'No rush — periods don\'t flood. You have time to walk calmly. If you\'re at school, a teacher, the school social worker or the school nurse can help.',
            },
            {
              num: 3,
              title: 'Use a pad, liner, or toilet paper backup',
              detail: 'Pads stick to the inside of your underwear. If you don\'t have one, fold toilet paper into a thick layer and replace it through the day until you can get a real pad.',
            },
            {
              num: 4,
              title: 'Tell a trusted adult when you\'re ready',
              detail: 'A parent, school nurse, older sibling, or family friend. You don\'t need to make it a big deal — "I got my period" is enough.',
            },
            {
              num: 5,
              title: 'Track the day in this app',
              detail: 'Log today as your first period day so you can start to see your own pattern. Most cycles take a year or two to settle into a regular rhythm.',
            },
          ].map(step => (
            <li key={step.num} className="flex items-start gap-2.5">
              <div className="w-6 h-6 rounded-full bg-primary/15 flex items-center justify-center flex-shrink-0 mt-0.5">
                <span className="text-xs font-bold text-primary">{step.num}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{step.title}</p>
                <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-4 pt-3 border-t border-pink-200/40 dark:border-pink-800/20 space-y-2.5" data-testid="first-periods-help">
          <h4 className="text-xs font-semibold">When to get help</h4>
          <div>
            <p className="text-[0.6875rem] font-medium">{FIRST_PERIODS_144_HEADING}</p>
            <ul className="list-disc pl-4 text-[0.6875rem] text-muted-foreground leading-relaxed">
              {FIRST_PERIODS_144.map(t => <li key={t}>{t}.</li>)}
            </ul>
            <p className="text-[0.6875rem] font-medium mt-1"><With144 text={FIRST_PERIODS_144_REMINDER} /></p>
          </div>
          <div>
            <p className="text-[0.6875rem] font-medium">
              Get help straight away (your doctor or a hospital emergency department) if:
            </p>
            <ul className="list-disc pl-4 text-[0.6875rem] text-muted-foreground leading-relaxed">
              {FIRST_PERIODS_NOW.map(t => <li key={t}>{t}.</li>)}
            </ul>
          </div>
          <div>
            <p className="text-[0.6875rem] font-medium">
              Get help the same day (your doctor, or a hospital emergency department if you cannot reach them) if:
            </p>
            <ul className="list-disc pl-4 text-[0.6875rem] text-muted-foreground leading-relaxed">
              {FIRST_PERIODS_TODAY.map(t => <li key={t}>{t}.</li>)}
            </ul>
          </div>
          <div>
            <p className="text-[0.6875rem] font-medium">
              Make an appointment with your doctor (your paediatrician, family doctor or gynaecologist) if:
            </p>
            <ul className="list-disc pl-4 text-[0.6875rem] text-muted-foreground leading-relaxed">
              {FIRST_PERIODS_SEE_DOCTOR.map(t => <li key={t}>{t}.</li>)}
            </ul>
          </div>
          <p className="text-[0.6875rem] text-muted-foreground leading-relaxed">
            Tell a parent or another adult you trust. Based on ACOG Committee Opinion 651, pädiatrie schweiz,
            NICE NG88 and NHS guidance.
          </p>
        </div>
      </Card>

      {/* Section Navigation */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { id: 'changes', label: 'Body Changes', icon: Sparkles },
          { id: 'wellness', label: 'Wellness', icon: Heart },
          { id: 'prep', label: 'Period Prep', icon: Shield },
        ].map(s => (
          <Button
            key={s.id}
            variant={activeSection === s.id ? 'default' : 'outline'}
            aria-pressed={activeSection === s.id}
            size="sm"
            className="rounded-xl text-xs gap-1.5 flex-shrink-0"
            onClick={() => setActiveSection(activeSection === s.id ? null : s.id)}
          >
            <s.icon className="h-3.5 w-3.5" />
            {s.label}
          </Button>
        ))}
      </div>

      {/* Body Changes */}
      {activeSection === 'changes' && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            What's Happening to My Body?
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {bodyChangesData.map((item) => (
              <Card key={item.title} className="p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start gap-3">
                  <span className="text-2xl">{item.icon}</span>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="text-sm font-semibold">{item.title}</h4>
                      <Badge variant="outline" className="text-[0.625rem] px-1.5">{item.ageRange}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{item.description}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Wellness Tips */}
      {activeSection === 'wellness' && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-2">
            <Heart className="h-4 w-4" />
            Wellness & Self-Care
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {wellnessTips.map((tip) => (
              <Card key={tip.title} className="p-4 hover:shadow-md transition-shadow">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">
                    <tip.icon className={`h-4.5 w-4.5 ${tip.color}`} />
                  </div>
                  <div className="flex-1">
                    <h4 className="text-sm font-semibold mb-1">{tip.title}</h4>
                    <p className="text-xs text-muted-foreground leading-relaxed">{tip.tip}</p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Period Prep Checklist */}
      {activeSection === 'prep' && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Period Readiness Checklist
          </h3>

          <Card className="p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium">Your readiness</span>
              <span className="text-sm font-bold text-primary">{readinessPercent}%</span>
            </div>
            <Progress value={readinessPercent} className="h-2 mb-4" aria-label="Your readiness" />

            <div className="space-y-2">
              {periodPrepChecklist.map((item) => {
                const isChecked = checkedItems.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isChecked}
                    onClick={() => toggleCheck(item.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all ${
                      isChecked
                        ? 'bg-primary/10 border border-primary/20'
                        : 'bg-muted/40 border border-transparent hover:bg-muted/60'
                    }`}
                  >
                    <span className="text-lg" aria-hidden="true">{item.emoji}</span>
                    <span className={`flex-1 text-sm ${isChecked ? 'font-medium' : ''}`}>
                      {item.label}
                    </span>
                    {isChecked && <CheckCircle2 className="h-4 w-4 text-primary flex-shrink-0" />}
                  </button>
                );
              })}
            </div>

            {readinessPercent === 100 && (
              <div className="mt-4 p-3 rounded-xl bg-primary/5 border border-primary/20 text-center">
                <p className="text-sm font-semibold text-primary">
                  🎉 You're prepared! You've got this!
                </p>
              </div>
            )}
          </Card>

          <Card className="p-4" data-testid="tampon-tips">
            <h4 className="text-sm font-semibold mb-2">Tampons and cups</h4>
            <ul className="list-disc pl-4 space-y-1 text-xs text-muted-foreground leading-relaxed">
              {TAMPON_TIPS.map(t => <li key={t}>{t}</li>)}
            </ul>
          </Card>
        </div>
      )}

      {/* Someone to talk to (147, 144, confidentiality) and what happens to her data. */}
      <Card className="p-4" data-testid="first-periods-talk">
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <Heart className="h-4 w-4" aria-hidden="true" />
          Someone to talk to
        </h3>
        <ul className="space-y-1.5 text-xs text-muted-foreground leading-relaxed">
          {TALK_TO_SOMEONE.map(t => <li key={t}>{t}</li>)}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline" className="tap-target"><a href="tel:147">Call 147</a></Button>
          <Button asChild size="sm" variant="outline" className="tap-target"><a href="tel:144">{FIRST_PERIODS_144_BUTTON}</a></Button>
        </div>
      </Card>

      <Card className="p-4" data-testid="first-periods-privacy">
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <Shield className="h-4 w-4" aria-hidden="true" />
          Your data
        </h3>
        <ul className="list-disc pl-4 space-y-1 text-xs text-muted-foreground leading-relaxed">
          {YOUNG_DATA_PRIVACY.map(t => <li key={t}>{t}</li>)}
        </ul>
      </Card>

      {/* Quick Resources */}
      <Card className="p-4">
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <BookOpen className="h-4 w-4" />
          Learn More
        </h3>
        <div className="space-y-2">
          {/* Each row opens Ask AI with the question filled in (they used to lead nowhere). */}
          {[
            { title: 'What is a period?', subtitle: 'The basics explained simply', q: 'What is a period, explained simply for someone who has not had one yet?' },
            { title: 'Puberty timeline', subtitle: 'What happens and when', q: 'What happens during puberty, and roughly when?' },
            { title: 'How to talk to parents', subtitle: 'Starting the conversation', q: 'How can I start talking to my parents about periods?' },
            { title: 'Period products guide', subtitle: 'Pads, tampons & more', q: 'What period products are there (pads, tampons, cups, period pants) and how do I choose?' },
          ].map((resource) => (
            <button
              key={resource.title}
              type="button"
              onClick={() => navigate(`/dashboard/ai-doctor?q=${encodeURIComponent(resource.q)}`)}
              className="w-full flex items-center justify-between p-3 rounded-xl bg-muted/40 hover:bg-muted/60 transition-colors text-left"
            >
              <div>
                <p className="text-sm font-medium">{resource.title}</p>
                <p className="text-xs text-muted-foreground">{resource.subtitle}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
