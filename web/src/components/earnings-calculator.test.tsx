import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EarningsCalculator } from './earnings-calculator';
import { I18nProvider } from '@/lib/i18n';

describe('EarningsCalculator', () => {
  it('shows net host earnings after the 12 percent platform fee', () => {
    render(<I18nProvider><EarningsCalculator /></I18nProvider>);
    expect(screen.getByText('Estimated host earning')).toBeInTheDocument();
    expect(screen.getByText('2,640')).toBeInTheDocument();
    expect(screen.getByText('Gross parking sales')).toBeInTheDocument();
  });
});
