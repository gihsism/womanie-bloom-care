import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import GuideCard from './GuideCard';
import MethodComparisonCard from './MethodComparisonCard';
import { GUIDES } from '@/lib/stageGuides';

describe('GuideCard / MethodComparisonCard', () => {
  it('folded until opened, then shows the points, the doctor line and the source', () => {
    const g = GUIDES.find(x => x.id === 'vaginal-pelvic')!;
    render(<GuideCard guide={g} />);
    expect(screen.queryByText(/Low-dose vaginal oestrogen/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Vaginal dryness, sex and the pelvic floor/ }));
    expect(screen.getByText(/Low-dose vaginal oestrogen/)).toBeInTheDocument();
    expect(screen.getByText(/any bleeding after menopause/)).toBeInTheDocument();
    expect(screen.getByText(/Based on NICE guidelines NG23/)).toBeInTheDocument();
  });
  it('opens by default from a link', () => {
    render(<GuideCard guide={GUIDES[0]} defaultOpen />);
    expect(screen.getByText(/confidential talk with the pharmacist/)).toBeInTheDocument();
  });
  it('method comparison lists the methods with typical-use figures', () => {
    render(<MethodComparisonCard />);
    fireEvent.click(screen.getByRole('button', { name: /Contraception methods compared/ }));
    expect(screen.getByText('Implant').closest('li')!.textContent).toContain('More than 99%');
    expect(screen.getByText('Condom').closest('li')!.textContent).toContain('82%');
  });
});
