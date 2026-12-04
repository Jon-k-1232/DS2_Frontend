import { render, screen, within } from '@testing-library/react';
import AuditDetailDialog from './AuditDetailDialog';
import { context } from '../../App';
import { fetchAccountAuditDetail } from '../../Services/ApiCalls/AccountAuditCalls';
import { codeLabel, severityLabel } from './auditFormatters';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AccountAuditCalls', () => ({ fetchAccountAuditDetail: jest.fn(), openAuditPdf: jest.fn() }));

test('severity reads in sentence case and codes read as labels', () => {
   expect(severityLabel('high')).toBe('High');
   expect(severityLabel('MEDIUM')).toBe('Medium');
   expect(severityLabel(undefined)).toBe('Low');
   expect(codeLabel('exception_flagged')).toBe('Exception flagged');
   expect(codeLabel('reversed')).toBe('Reversed');
   expect(codeLabel('invoice_total_mismatch')).toBe('Invoice total mismatch');
   expect(codeLabel(null)).toBe('—');
});

test('the dialog shows severities and discrepancy and ledger codes as readable labels', async () => {
   fetchAccountAuditDetail.mockResolvedValue({
      audit: {
         audit_id: 7,
         discrepancy_count: 2,
         discrepancies: [
            { severity: 'high', kind: 'exception_flagged', detail: 'Receipt bounced.' },
            { severity: 'medium', kind: 'reversed', invoice_number: 'INV-1', detail: 'Receipt reversed.' }
         ],
         ledger: [{ date: '2026-09-01', type: 'exception_flagged', description: 'Check', running_balance: 0 }]
      }
   });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 1, userID: 1, token: 't' } }}>
         <AuditDetailDialog auditId={7} open onClose={() => {}} />
      </context.Provider>
   );
   const fix = (await screen.findByText('What to fix')).parentElement;
   expect(within(fix).getByText('High')).toBeVisible();
   expect(within(fix).getByText('Medium')).toBeVisible();
   expect(within(fix).queryByText('HIGH')).not.toBeInTheDocument();
   expect(within(fix).getByText(/^Exception flagged/)).toBeVisible();
   expect(within(fix).getByText(/^Reversed \(INV-1\)/)).toBeVisible();
   expect(screen.queryByText(/exception_flagged|exception flagged/)).not.toBeInTheDocument();
   expect(screen.getByRole('cell', { name: 'Exception flagged' })).toBeInTheDocument();
});
