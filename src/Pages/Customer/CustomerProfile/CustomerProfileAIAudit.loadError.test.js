import { fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../App';
import CustomerProfileAIAudit from './CustomerProfileAIAudit';
import { fetchAuditsForCustomer } from '../../../Services/ApiCalls/AccountAuditCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/AccountAuditCalls', () => ({ fetchAuditsForCustomer: jest.fn(), openAuditPdf: jest.fn() }));
jest.mock('../../AccountAudit/AuditDetailDialog', () => () => null);

const loggedInUser = { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'super admin' };

test('a failed read is not "No audits yet", and Retry shows the audit history', async () => {
   fetchAuditsForCustomer
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValue({ audits: [{ audit_id: 4, created_at: '2026-11-01T12:00:00Z', run_by_display_name: 'Recovered auditor', status: 'completed', audit_balance: 10, app_invoice_total: 10, balance_difference: 0 }] });
   render(
      <context.Provider value={{ loggedInUser }}>
         <CustomerProfileAIAudit profileData={{ customerData: { customerData: { customer_id: 7 } } }} />
      </context.Provider>
   );
   expect(await screen.findByRole('alert')).toHaveTextContent('Audit history could not be loaded. Network Error');
   expect(screen.queryByText(/No audits yet/)).not.toBeInTheDocument();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Recovered auditor')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchAuditsForCustomer).toHaveBeenLastCalledWith(7, 9001, 90013, 'local');
});
