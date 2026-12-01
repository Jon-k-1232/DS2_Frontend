/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { context } from '../../../App';
import { TransferHistoryTable } from '../../../Pages/Payments/ReceiptCreditTransfer';
import DeleteJobCategory from '../../../Pages/Jobs/JobForms/DeleteJob/DeleteJobCategory';
import DeleteUser from '../../../Pages/Account/AccountForms/DeleteUser/DeleteUser';
import DeleteWorkDescription from '../../../Pages/WorkDescriptions/WorkDescriptionForms/DeleteWorkDescription/DeleteWorkDescription';
import EditWorkDescription from '../../../Pages/WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Lookups/useJobDependencies', () => () => ({ grid: { rows: [], columns: [] }, total: 0, loading: false }));
jest.mock('../../DataGrids/DataGrid', () => () => null);
jest.mock('../../../Pages/WorkDescriptions/WorkDescriptionForms/WorkDescriptionSubComponents/WorkDescriptionOptions', () => () => null);

// An instant that is still the previous evening in Phoenix.
const CREATED = '2026-11-20T02:30:00.000Z';
const TIME = 'November 19, 2026 07:30 PM';

const signedIn = page => render(
   <MemoryRouter>
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>{page}</context.Provider>
   </MemoryRouter>
);
const forms = [
   ['delete job category', 'Created At:', created_at => <DeleteJobCategory customerData={{}} jobCategoryData={{ customer_job_category_id: 1, customer_job_category: 'Tax', created_at }} />],
   ['delete user', 'Created At:', created_at => <DeleteUser customerData={{}} userData={{ user_id: 99, created_at }} />],
   ['delete work description', 'Created on:', created_at => <DeleteWorkDescription customerData={{}} workDescriptionData={{ general_work_description_id: 1, created_at }} />],
   ['edit work description', 'Created on:', created_at => <EditWorkDescription customerData={{}} workDescriptionData={{ general_work_description_id: 1, created_at }} />]
];

test('runs west of UTC', () => {
   expect(new Date(CREATED).getTimezoneOffset()).toBe(420);
});

test.each(forms)('the %s form shows the creation day, with the local time in a tooltip', async (_, label, form) => {
   signedIn(form(CREATED));
   const created = screen.getByRole('definition', { name: label });
   expect(created).toHaveTextContent(/^Nov 19, 2026$/);
   const day = within(created).getByText('Nov 19, 2026');
   expect(day).toHaveAttribute('tabindex', '0');
   fireEvent.mouseOver(day);
   expect(await screen.findByRole('tooltip')).toHaveTextContent(TIME);
});

test.each(forms)('the %s form without a creation time shows N/A and nothing to focus', (_, label, form) => {
   signedIn(form(undefined));
   const created = screen.getByRole('definition', { name: label });
   expect(created).toHaveTextContent(/^N\/A$/);
   expect(created.querySelector('[tabindex]')).toBeNull();
});

test('a transfer history row shows the day, with the local time in a tooltip', async () => {
   render(<TransferHistoryTable title='Transfers' transfers={[{ transfer_id: 1, created_at: CREATED, amount: 5 }]} />);
   const day = screen.getByText('Nov 19, 2026');
   expect(day).toHaveAttribute('tabindex', '0');
   fireEvent.mouseOver(day);
   expect(await screen.findByRole('tooltip')).toHaveTextContent(TIME);
});
