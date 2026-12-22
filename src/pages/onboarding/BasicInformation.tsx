import { DATE_FMT } from '@/lib/dateFormat';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar as CalendarIcon, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RequiredMark } from '@/components/ui/required-mark';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { useOnboarding } from '@/contexts/OnboardingContext';
import ProgressBar from '@/components/onboarding/ProgressBar';
import { usePageTitle } from '@/hooks/usePageTitle';
import { dobInFuture, withDobPart } from '@/lib/dobParts';

const BasicInformation = () => {
  usePageTitle('Getting started');
  const navigate = useNavigate();
  const { data, updateBasicInfo, setCurrentStep } = useOnboarding();
  // One date picker open at a time; picking a day closes it (it used to
  // stay open over the Finish button on a phone).
  const [openPicker, setOpenPicker] = useState<number | null>(null);
  
  const [dateOfBirth, setDateOfBirth] = useState<Date | undefined>(data.basicInfo.dateOfBirth);
  const [height, setHeight] = useState(data.basicInfo.height || '');
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>(data.basicInfo.heightUnit);
  const [heightFeet, setHeightFeet] = useState(data.basicInfo.heightFeet || '');
  const [heightInches, setHeightInches] = useState(data.basicInfo.heightInches || '');
  const [weight, setWeight] = useState(data.basicInfo.weight || '');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>(data.basicInfo.weightUnit);
  const [bloodType, setBloodType] = useState(data.basicInfo.bloodType || '');

  const isFormValid = () => {
    if (!dateOfBirth || dobInFuture(dateOfBirth)) return false;
    if (heightUnit === 'cm' && (!height || Number(height) <= 0)) return false;
    if (heightUnit === 'ft' && (!heightFeet || Number(heightFeet) <= 0)) return false;
    if (!weight || Number(weight) <= 0) return false;
    return true;
  };

  const handleContinue = () => {
    updateBasicInfo({
      dateOfBirth,
      height: heightUnit === 'cm' ? Number(height) : Number(heightFeet) * 30.48 + Number(heightInches || 0) * 2.54,
      heightUnit,
      heightFeet: heightUnit === 'ft' ? Number(heightFeet) : undefined,
      heightInches: heightUnit === 'ft' ? Number(heightInches || 0) : undefined,
      weight: Number(weight),
      weightUnit,
      bloodType,
    });
    setCurrentStep(2);
    navigate('/onboarding/life-stage');
  };

  const handleSkip = () => {
    setCurrentStep(2);
    navigate('/onboarding/life-stage');
  };


  return (
    <div className="min-h-screen bg-background flex flex-col px-4 py-8">
      {/* Navigation */}
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={() => navigate('/welcome')}
          className="tap-target flex items-center gap-2 text-foreground hover:text-primary"
          aria-label="Go back"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
          <span className="text-sm">Back</span>
        </button>
        <a href="/" onClick={(e) => { e.preventDefault(); window.location.href = '/'; }} className="tap-target text-xl font-bold text-primary hover:opacity-80 transition-opacity">
          Womanie
        </a>
      </div>

      <div className="flex-1 flex items-center justify-center">
      <div className="w-full max-w-2xl">
        <ProgressBar currentStep={1} totalSteps={3} />

        <div className="text-center mb-8">
          <h1 className="text-3xl lg:text-4xl font-bold mb-3">
            A few basics first
          </h1>
          <p className="text-muted-foreground">Age, height and weight change what counts as a normal result</p>
        </div>

        <Card className="p-6 lg:p-8">
          <div className="space-y-6">
            {/* Date of Birth */}
            <div className="space-y-2">
              {/* No single field to point at: the label names the group of
                  year / month / day (it pointed at a missing id="dob"). */}
              <Label id="dob-label">Date of Birth <RequiredMark /></Label>
              
              {/* Dropdown selectors for Year and Month */}
              <div className="flex gap-2" role="group" aria-labelledby="dob-label" aria-describedby={dobInFuture(dateOfBirth) ? 'dob-error' : undefined}>
                <Select 
                  value={dateOfBirth ? dateOfBirth.getFullYear().toString() : ''} 
                  onValueChange={(year) => {
                    setDateOfBirth(withDobPart(dateOfBirth, 'year', parseInt(year)));
                  }}
                >
                  <SelectTrigger aria-label="Birth year" aria-required="true" aria-invalid={dobInFuture(dateOfBirth) || undefined} className="flex-1">
                    <SelectValue placeholder="Year" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from({ length: 124 }, (_, i) => new Date().getFullYear() - i).map(year => (
                      <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select 
                  value={dateOfBirth ? dateOfBirth.getMonth().toString() : ''} 
                  onValueChange={(month) => {
                    setDateOfBirth(withDobPart(dateOfBirth, 'month', parseInt(month)));
                  }}
                >
                  <SelectTrigger aria-label="Birth month" aria-required="true" className="flex-1">
                    <SelectValue placeholder="Month" />
                  </SelectTrigger>
                  <SelectContent>
                    {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((month, i) => (
                      <SelectItem key={i} value={i.toString()}>{month}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Input aria-label="Birth day"
                  aria-required="true"
                  inputMode="numeric"
                  type="number"
                  placeholder="Day"
                  min="1"
                  max="31"
                  value={dateOfBirth ? dateOfBirth.getDate() : ''}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '') {
                      return; // Don't update if empty
                    }
                    const day = parseInt(value);
                    if (day >= 1 && day <= 31) {
                      setDateOfBirth(withDobPart(dateOfBirth, 'day', day));
                    }
                  }}
                  className="w-20"
                />
              </div>

              {/* Calendar picker as alternative */}
              <Popover open={openPicker === 0} onOpenChange={(o) => setOpenPicker(o ? 0 : null)}>
                <PopoverTrigger asChild>
                  <Button
                    id="dob-picker"
                    aria-labelledby="dob-label dob-picker"
                    variant="outline"
                    className={cn(
                      'w-full justify-start text-left font-normal',
                      !dateOfBirth && 'text-muted-foreground'
                    )}
                  >
                    <CalendarIcon aria-hidden="true" className="mr-2 h-4 w-4" />
                    {dateOfBirth ? format(dateOfBirth, DATE_FMT) : <span>Or pick from calendar</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={dateOfBirth}
                    onSelect={(d) => { setDateOfBirth(d); setOpenPicker(null); }}
                    disabled={(date) => date > new Date() || date < new Date('1900-01-01')}
                    initialFocus
                    captionLayout="dropdown-buttons"
                    fromYear={1900}
                    toYear={new Date().getFullYear()}
                    className="pointer-events-auto"
                  />
                </PopoverContent>
              </Popover>
              {dobInFuture(dateOfBirth) && (
                <p id="dob-error" role="alert" className="text-sm text-destructive">Your date of birth cannot be in the future.</p>
              )}
            </div>

            {/* Height */}
            <div className="space-y-2">
              <Label htmlFor="height">Height <RequiredMark /></Label>
              <div className="flex gap-2">
                {heightUnit === 'cm' ? (
                  <Input
                    id="height"
                    required
                    type="number"
                    placeholder="170"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="flex-1"
                  />
                ) : (
                  <>
                    <Input aria-label="Height (feet)"
                      id="height"
                      required
                      type="number"
                      placeholder="5"
                      value={heightFeet}
                      onChange={(e) => setHeightFeet(e.target.value)}
                      className="flex-1"
                    />
                    <Input aria-label="Height (inches)"
                      type="number"
                      placeholder="7"
                      value={heightInches}
                      onChange={(e) => setHeightInches(e.target.value)}
                      className="flex-1"
                    />
                  </>
                )}
                <Select value={heightUnit} onValueChange={(value: 'cm' | 'ft') => setHeightUnit(value)}>
                  <SelectTrigger aria-label="Height unit" className="w-24">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cm">cm</SelectItem>
                    <SelectItem value="ft">ft/in</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Weight */}
            <div className="space-y-2">
              <Label htmlFor="weight">Weight <RequiredMark /></Label>
              <div className="flex gap-2">
                <Input
                  id="weight"
                  required
                  type="number"
                  placeholder={weightUnit === 'kg' ? '65' : '143'}
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="flex-1"
                />
                <Select value={weightUnit} onValueChange={(value: 'kg' | 'lbs') => setWeightUnit(value)}>
                  <SelectTrigger aria-label="Weight unit" className="w-24">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="kg">kg</SelectItem>
                    <SelectItem value="lbs">lbs</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Blood Type */}
            <div className="space-y-2">
              <Label htmlFor="bloodType">
                Blood Type <span className="text-muted-foreground text-sm">(Optional)</span>
              </Label>
              <Select value={bloodType} onValueChange={setBloodType}>
                <SelectTrigger id="bloodType">
                  <SelectValue placeholder="Select blood type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="A+">A+</SelectItem>
                  <SelectItem value="A-">A-</SelectItem>
                  <SelectItem value="B+">B+</SelectItem>
                  <SelectItem value="B-">B-</SelectItem>
                  <SelectItem value="AB+">AB+</SelectItem>
                  <SelectItem value="AB-">AB-</SelectItem>
                  <SelectItem value="O+">O+</SelectItem>
                  <SelectItem value="O-">O-</SelectItem>
                  <SelectItem value="prefer-not-to-say">Prefer not to say</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-8 space-y-4">
            <Button
              className="w-full"
              onClick={handleContinue}
              disabled={!isFormValid()}
            >
              Continue
            </Button>
            <button
              type="button"
              onClick={handleSkip}
              className="tap-target w-full text-sm text-muted-foreground hover:text-primary transition-colors"
            >
              Skip for now
            </button>
          </div>
        </Card>
      </div>
      </div>
    </div>
  );
};

export default BasicInformation;
