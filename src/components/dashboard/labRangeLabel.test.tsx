import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import ResultsRangeChart from './ResultsRangeChart';

// The range printed next to a result is always the range from her lab's
// report (the analyser copies it verbatim and leaves it empty when the lab
// printed none; api/analyze-document.ts rule E). So the cards call it "your
// lab's range", not "healthy" (seen live 2026-12-02: "24% below healthy 50-150").
// If an app-supplied fallback range is ever shown, label it "typical range".

describe('result cards name the range as her lab\'s', () => {
  it('ResultsRangeChart legend', () => {
    render(<ResultsRangeChart medicalData={[{ id: '1', title: 'Vitamin D', value: '38', unit: 'nmol/L', reference_range: '50-150', status: 'abnormal', data_type: 'lab_result' }]} />);
    expect(screen.getByText(/Shaded zone = your lab's range/)).toBeInTheDocument();
  });

  it('no "healthy range" label left on the screens that show the lab\'s printed range', () => {
    for (const f of [
      'src/pages/MedicalHistory.tsx',
      'src/pages/dashboard/PanelDetail.tsx',
      'src/components/records/TestTrend.tsx',
      'src/components/dashboard/ResultsRangeChart.tsx',
    ]) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/healthy range|healthy \{refRange\}/i);
    }
    expect(readFileSync('src/pages/MedicalHistory.tsx', 'utf8')).toContain("your lab's range {refRange}");
  });
});
