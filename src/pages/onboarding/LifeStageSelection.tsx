import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Baby, Calendar, Heart, Flower2, Sunset, Shield, Syringe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useOnboarding } from '@/contexts/OnboardingContext';
import ProgressBar from '@/components/onboarding/ProgressBar';
import { usePageTitle } from '@/hooks/usePageTitle';

const lifeStages = [
  {
    value: 'pre-menstrual',
    icon: Flower2,
    title: 'Before first period',
    description: 'Getting ready for a first period',
  },
  {
    value: 'regular-cycle',
    icon: Calendar,
    title: 'Period tracking',
    description: 'Tracking my cycle',
  },
  {
    value: 'contraception',
    icon: Shield,
    title: 'Contraception',
    description: 'Using the pill or another method',
  },
  {
    value: 'trying-to-conceive',
    icon: Heart,
    title: 'Trying to conceive',
    description: 'Planning pregnancy',
  },
  {
    value: 'ivf',
    icon: Syringe,
    title: 'IVF or fertility treatment',
    description: 'Going through a treatment cycle',
  },
  {
    value: 'pregnant',
    icon: Baby,
    title: 'Pregnancy',
    description: 'Expecting a baby',
  },
  {
    value: 'postpartum',
    icon: Baby,
    title: 'After birth',
    description: 'Your recovery and your baby',
  },
  {
    value: 'menopause',
    icon: Sunset,
    title: 'Menopause or after menopause',
    description: 'Managing menopause',
  },
];

export const STAGES_WITHOUT_SETUP: readonly string[] = ['pre-menstrual', 'ivf'];

const LifeStageSelection = () => {
  usePageTitle('Getting started');
  const navigate = useNavigate();
  const { data, updateLifeStage, setCurrentStep } = useOnboarding();
  const [selectedStage, setSelectedStage] = useState(data.lifeStage.stage);

  const handleContinue = () => {
    if (selectedStage) {
      updateLifeStage(selectedStage);
      setCurrentStep(3);
      // Stages with nothing more to ask go straight to the end (the IVF
      // tracker asks for its dates on the stage page).
      navigate(STAGES_WITHOUT_SETUP.includes(selectedStage) ? '/onboarding/success' : '/onboarding/mode-setup');
    }
  };

  const handleBack = () => {
    setCurrentStep(1);
    navigate('/onboarding/basic-info');
  };

  return (
    <div className="min-h-screen bg-background flex flex-col px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={handleBack}
          className="tap-target flex items-center gap-2 text-foreground hover:text-primary transition-colors"
          aria-label="Go back"
        >
          <ArrowLeft className="h-5 w-5" />
          <span className="text-sm">Back</span>
        </button>
        <a href="/" onClick={(e) => { e.preventDefault(); window.location.href = '/'; }} className="tap-target text-xl font-bold text-primary hover:opacity-80 transition-opacity">
          Womanie
        </a>
      </div>

      <div className="flex-1 flex items-center justify-center">
        <div className="w-full max-w-2xl">
          <ProgressBar currentStep={2} totalSteps={3} />

          <div className="text-center mb-8">
            <h1 id="life-stage-heading" className="text-3xl lg:text-4xl font-bold mb-3">
              Which stage are you in right now?
            </h1>
            <p className="text-muted-foreground">
              Home will show what matters for this stage. You can change it later.
            </p>
          </div>

          <RadioGroup
            value={selectedStage}
            onValueChange={(value) => setSelectedStage(value as typeof selectedStage)}
            className="space-y-4"
            aria-labelledby="life-stage-heading"
          >
            {lifeStages.map((stage) => {
              const Icon = stage.icon;
              // The radio is the keyboard control (arrow keys). An empty <label> for
              // it is stretched over the card, so a click anywhere picks the stage
              // (was a mouse-only <Card onClick>); the card shows the focus ring.
              // The radio is named by the title and described by the line below.
              return (
                <Card
                  key={stage.value}
                  className={`relative p-6 cursor-pointer transition-all duration-300 hover:shadow-lg hover:border-primary/50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 ${
                    selectedStage === stage.value ? 'border-primary bg-primary/5' : ''
                  }`}
                >
                  <label htmlFor={stage.value} aria-hidden="true" className="absolute inset-0 rounded-lg cursor-pointer" />
                  <div className="flex items-center gap-4">
                    <RadioGroupItem
                      value={stage.value}
                      id={stage.value}
                      aria-labelledby={`${stage.value}-title`}
                      aria-describedby={`${stage.value}-desc`}
                    />
                    <div className="flex-1 flex items-center gap-4">
                      <div
                        className={`w-12 h-12 rounded-full flex items-center justify-center ${
                          selectedStage === stage.value ? 'bg-primary/20' : 'bg-muted'
                        }`}
                      >
                        <Icon
                          aria-hidden="true"
                          className={`h-6 w-6 ${
                            selectedStage === stage.value ? 'text-primary' : 'text-muted-foreground'
                          }`}
                        />
                      </div>
                      <div className="flex-1">
                        <span id={`${stage.value}-title`} className="text-lg font-bold leading-none cursor-pointer">
                          {stage.title}
                        </span>
                        <p id={`${stage.value}-desc`} className="text-sm text-muted-foreground">{stage.description}</p>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </RadioGroup>

          <Button
            className="w-full mt-8"
            onClick={handleContinue}
            disabled={!selectedStage}
          >
            Continue
          </Button>
        </div>
      </div>
    </div>
  );
};

export default LifeStageSelection;
