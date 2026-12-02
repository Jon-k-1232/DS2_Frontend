import { render, screen } from '@testing-library/react';
import HoldReasonBadge from './HoldReasonBadge';

describe('HoldReasonBadge', () => {
   it('renders the friendly label for a known hold reason', () => {
      render(<HoldReasonBadge reason='no_matching_customer' />);
      expect(screen.getByText('No client match')).toBeInTheDocument();
   });

   it('falls back to the raw reason for an unknown value', () => {
      render(<HoldReasonBadge reason='something_invented' />);
      expect(screen.getByText('something_invented')).toBeInTheDocument();
   });

   it('handles missing reason gracefully', () => {
      render(<HoldReasonBadge />);
      expect(screen.getByText('Unknown')).toBeInTheDocument();
   });

   it('renders distinct labels for the seven primary hold reasons', () => {
      const cases = [
         ['employee_not_matched', 'Employee unmatched'],
         ['low_ai_confidence', 'Low confidence'],
         ['ambiguous_category', 'Ambiguous category'],
         ['missing_required_field', 'Missing field'],
         ['new_customer_needs_addition', 'New client – needs to be added'],
         ['bedrock_error', 'AI error'],
         ['ai_cost_cap_reached', 'Cost cap']
      ];
      for (const [reason, expected] of cases) {
         const { unmount } = render(<HoldReasonBadge reason={reason} />);
         expect(screen.getByText(expected)).toBeInTheDocument();
         unmount();
      }
   });

   it('renders the two newer hold reasons (auto-ingest-orchestrator.js HOLD_REASONS)', () => {
      const cases = [
         ['ambiguous_customer_match', 'Ambiguous client match'],
         ['missing_current_year_job', 'No job for the requested tax year']
      ];
      for (const [reason, expected] of cases) {
         const { unmount } = render(<HoldReasonBadge reason={reason} />);
         expect(screen.getByText(expected)).toBeInTheDocument();
         unmount();
      }
   });

   it('renders the no_matching_job hold reason as "No matching job"', () => {
      render(<HoldReasonBadge reason='no_matching_job' />);
      expect(screen.getByText('No matching job')).toBeInTheDocument();
      expect(screen.queryByText('no_matching_job')).not.toBeInTheDocument();
   });

   // WCAG contrast of the chip's rendered text over its rendered background.
   const channel = value => { const c = value / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
   const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
   const parse = css => { const [r, g, b, a = 1] = css.match(/[\d.]+/g).map(Number); return { rgb: [r, g, b], alpha: a }; };
   const contrastOf = () => {
      const chip = screen.getByTestId('hold-reason-badge');
      const { color, backgroundColor } = window.getComputedStyle(chip);
      const background = parse(backgroundColor).rgb;
      const text = parse(color);
      const blended = text.rgb.map((value, index) => value * text.alpha + background[index] * (1 - text.alpha));
      const [light, dark] = [luminance(blended), luminance(background)].sort((a, b) => b - a);
      return (light + 0.05) / (dark + 0.05);
   };

   it('the yellow low-confidence badge has dark text that meets 4.5:1 contrast', () => {
      render(<HoldReasonBadge reason='low_ai_confidence' />);
      const chip = screen.getByTestId('hold-reason-badge');
      expect(chip).toHaveStyle({ backgroundColor: '#fbc02d' });
      expect(window.getComputedStyle(chip).color).not.toBe('white');
      expect(contrastOf()).toBeGreaterThanOrEqual(4.5);
   });

   it('the other badges keep white text', () => {
      render(<HoldReasonBadge reason='no_matching_customer' />);
      expect(screen.getByTestId('hold-reason-badge')).toHaveStyle({ color: 'white' });
   });

   it('renders the transaction_deleted hold reason', () => {
      render(<HoldReasonBadge reason='transaction_deleted' />);
      expect(screen.getByText('Transaction deleted — review again')).toBeInTheDocument();
   });
});
