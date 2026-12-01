import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ClientRatesPage from './ClientRatesPage';
import { context } from '../../App';
import { fetchClientRates, saveRateAgreement } from '../../Services/ApiCalls/AnalyticsCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/AnalyticsCalls', () => ({ fetchClientRates: jest.fn(), downloadClientRatesCsv: jest.fn(), saveRateAgreement: jest.fn() }));
jest.mock('./useExcludedCustomers', () => {
   const value = { ready: true, excludedIds: [], filter: null };
   return () => value;
});
jest.mock('../../Components/BillingEntities/EntityPicker', () => () => null);
jest.mock('@mui/x-data-grid', () => ({
   DataGrid: ({ rows, columns, onRowClick }) => (
      <div>
         {rows.map(row => (
            <div key={row.id}>
               <button onClick={() => onRowClick({ row })}>{row.display_name}</button>
               {columns.filter(column => column.renderCell).map(column => (
                  <span key={column.field}>{column.renderCell({ row, value: row[column.field], tabIndex: 0 })}</span>
               ))}
            </div>
         ))}
      </div>
   )
}));

const year = new Date().getFullYear();
const rates = {
   clientRates: {
      years: [year - 1, year],
      clients: [{ customer_id: 3, display_name: 'Acme', is_active: true, years: {} }],
      firm: { years: {}, last_full_year: year - 1 }
   }
};
const mount = () =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>
         <ClientRatesPage />
      </context.Provider>
   );
const openConfirmation = async () => {
   mount();
   fireEvent.click(await screen.findByRole('button', { name: 'Acme' }));
   fireEvent.change(screen.getByLabelText('Agreed $/hr'), { target: { value: '150' } });
   fireEvent.click(screen.getByRole('button', { name: 'Save' }));
   return screen.getByRole('dialog', { name: 'Save agreed rate?' });
};

beforeEach(() => {
   fetchClientRates.mockResolvedValue(rates);
   saveRateAgreement.mockResolvedValue({ status: 200 });
});
afterEach(() => jest.restoreAllMocks());

test('saving an agreed rate asks first, and Cancel saves nothing and keeps the entry', async () => {
   const dialog = await openConfirmation();
   expect(within(dialog).getByText(`Save an agreed rate of $150.00/hr for Acme for ${year}?`)).toBeInTheDocument();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

   expect(screen.queryByRole('dialog', { name: 'Save agreed rate?' })).not.toBeInTheDocument();
   expect(screen.getByLabelText('Agreed $/hr')).toHaveValue(150);
   expect(saveRateAgreement).not.toHaveBeenCalled();
});

test('confirming saves the rate and reloads the report', async () => {
   const dialog = await openConfirmation();

   fireEvent.click(within(dialog).getByRole('button', { name: 'Save rate' }));

   await waitFor(() => expect(fetchClientRates).toHaveBeenCalledTimes(2));
   expect(saveRateAgreement).toHaveBeenCalledTimes(1);
   expect(saveRateAgreement).toHaveBeenCalledWith(9001, 90013, { customerId: 3, year, agreedRate: 150 });
});

test('a failed rates load shows an error instead of an empty list, and Retry loads it', async () => {
   jest.spyOn(console, 'error').mockImplementation(() => {});
   fetchClientRates.mockRejectedValueOnce(new Error('Rates unavailable'));
   mount();
   expect(await screen.findByText('Rates unavailable')).toBeInTheDocument();

   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByRole('button', { name: 'Acme' })).toBeInTheDocument();
   expect(screen.queryByText('Rates unavailable')).not.toBeInTheDocument();
   expect(fetchClientRates).toHaveBeenCalledTimes(2);
});

test('shows firm rates and explains each derived client amount', async () => {
   const formula = 'Last effective rate adjusted by median growth.';
   fetchClientRates.mockResolvedValue({ clientRates: {
      years: [year - 1],
      firm: { last_full_year: year - 1, years: { [year - 1]: { median_rate: 120 } }, median_yoy_pct: 5.5, suggestion_formula: formula },
      clients: [{ customer_id: 3, display_name: 'Acme', is_active: true, suggested_rate: 125,
         years: { [year - 1]: { rate_variance: -15, margin: 1120 } } }]
   } });
   mount();
   expect(screen.getByRole('heading', { level: 1, name: 'Client Rates' })).toBeVisible();
   expect(await screen.findByRole('group', { name: `Firm median rate ${year - 1}` })).toHaveTextContent('$120.00');
   const growth = screen.getByRole('group', { name: 'Median YoY rate growth' });
   expect(growth).toHaveTextContent('+5.5%');
   for (const [target, definition] of [
      [growth, formula],
      [screen.getByText('$-15.00'), 'Effective hourly rate minus the agreed hourly rate'],
      [screen.getByText('$1,120.00'), 'Net issued for the cohort minus the cost of its labor'],
      [screen.getByText('$125.00'), formula]
   ]) {
      fireEvent.mouseOver(target);
      expect(await screen.findByRole('tooltip')).toHaveTextContent(definition);
      fireEvent.mouseLeave(target);
      await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
   }
});
