import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../../App';
import CustomerProfileAIAudit from './CustomerProfileAIAudit';
import { fetchAuditsForCustomer } from '../../../Services/ApiCalls/AccountAuditCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../Services/ApiCalls/AccountAuditCalls', () => ({ fetchAuditsForCustomer: jest.fn(), openAuditPdf: jest.fn() }));
jest.mock('../../AccountAudit/AuditDetailDialog', () => () => null);

const loggedInUser = { accountID: 9001, userID: 90013, token: 'local', accessLevel: 'super admin' };

test('an auditor sees who can run an account audit without a link to the report', () => {
   render(
      <context.Provider value={{ loggedInUser: { ...loggedInUser, accessLevel: 'auditor' } }}>
         <MemoryRouter><CustomerProfileAIAudit profileData={{ customerData: { customerData: { customer_id: 7 } } }} /></MemoryRouter>
      </context.Provider>
   );
   expect(screen.getByText('A super admin can run an account audit.')).toBeVisible();
   expect(screen.queryByRole('link', { name: 'Run an account audit' })).not.toBeInTheDocument();
});

test('a failed read is not "No audits yet", and Retry shows the audit history', async () => {
   fetchAuditsForCustomer
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValue({ audits: [{ audit_id: 4, created_at: '2026-11-01T12:00:00Z', run_by_display_name: 'Recovered auditor', status: 'completed', audit_balance: 10, app_invoice_total: 10, balance_difference: 0 }] });
   render(
      <context.Provider value={{ loggedInUser }}>
         <MemoryRouter><CustomerProfileAIAudit profileData={{ customerData: { customerData: { customer_id: 7 } } }} /></MemoryRouter>
      </context.Provider>
   );
   expect(screen.getByRole('link', { name: 'Run an account audit' })).toHaveAttribute('href', '/reports/account-audit');
   expect(await screen.findByRole('alert')).toHaveTextContent('Audit history could not be loaded. Network Error');
   expect(screen.queryByText(/No audits yet/)).not.toBeInTheDocument();
   expect(screen.queryByRole('table')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Recovered auditor')).toBeInTheDocument();
   expect(screen.queryByRole('alert')).not.toBeInTheDocument();
   expect(fetchAuditsForCustomer).toHaveBeenLastCalledWith(7, 9001, 90013, 'local', undefined);
});

test('a client with audits in two businesses shows only the selected business balances and reports', async () => {
   const audit = (audit_id, billing_entity_id, run_by_display_name, audit_balance) => ({
      audit_id, billing_entity_id, run_by_display_name, audit_balance,
      created_at: '2026-11-01T12:00:00Z', status: 'completed', app_invoice_total: audit_balance, balance_difference: 0, pdf_available: true
   });
   // The whole history, as a server that ignores the business would answer.
   fetchAuditsForCustomer.mockResolvedValue({ audits: [audit(1, 2, 'Tax auditor', 111), audit(2, '3', 'Books auditor', 222), audit(3, null, 'Earlier auditor', 333)] });
   const page = (entityId, isDefaultBusiness = false) => (
      <context.Provider value={{ loggedInUser }}>
         <MemoryRouter><CustomerProfileAIAudit profileData={{ customerData: { customerData: { customer_id: 7 } } }} entityId={entityId} isDefaultBusiness={isDefaultBusiness} /></MemoryRouter>
      </context.Provider>
   );
   const { rerender } = render(page(2));

   expect(await screen.findByText('Tax auditor')).toBeInTheDocument();
   expect(screen.queryByText('Books auditor')).not.toBeInTheDocument();
   expect(screen.queryByText('Earlier auditor')).not.toBeInTheDocument();
   expect(screen.queryByText('$222.00')).not.toBeInTheDocument();
   expect(screen.getAllByRole('button', { name: 'View' })).toHaveLength(1);
   expect(screen.getAllByRole('button', { name: 'PDF' })).toHaveLength(1);
   expect(fetchAuditsForCustomer).toHaveBeenLastCalledWith(7, 9001, 90013, 'local', 2);

   rerender(page(3, true));

   expect(await screen.findByText('Books auditor')).toBeInTheDocument();
   // The default business also owns the audit that names no business.
   expect(screen.getByText('Earlier auditor')).toBeInTheDocument();
   expect(screen.queryByText('Tax auditor')).not.toBeInTheDocument();
   expect(screen.queryByText('$111.00')).not.toBeInTheDocument();
   expect(fetchAuditsForCustomer).toHaveBeenLastCalledWith(7, 9001, 90013, 'local', 3);

   rerender(page(4));

   expect(await screen.findByText('No audits yet for this client at this business.')).toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'View' })).not.toBeInTheDocument();
});
