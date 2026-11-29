import { render, screen } from '@testing-library/react';
import { context } from '../../App';
import BillableBlockedNotice, { blockedFromResponse } from './BillableBlockedNotice';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));

const mount = billableBlockedBy =>
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <BillableBlockedNotice blocked={blockedFromResponse({ billableBlockedBy, changed: { transactions: [{ transaction_id: 555 }] } }, {})} />
      </context.Provider>
   );

test('a non-billable job is named as the reason', () => {
   mount([{ kind: 'job', id: 9, label: 'Pro bono audit' }]);
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.getByText('The line was saved as not billable.')).toBeVisible();
   expect(screen.getByRole('button', { name: 'Bill anyway…' })).toBeVisible();
});

test('a rejected save names the job without claiming a saved line or offering Bill anyway', () => {
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <BillableBlockedNotice blocked={blockedFromResponse({ status: 409, billableBlockedBy: [{ kind: 'job', id: 9, label: 'Pro bono audit' }] }, {})} />
      </context.Provider>
   );
   expect(screen.getByText('Job: Pro bono audit is not billable.')).toBeVisible();
   expect(screen.queryByText('The line was saved as not billable.')).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Bill anyway…' })).not.toBeInTheDocument();
});

test('a job is listed beside the other kinds of rule', () => {
   mount([
      { kind: 'work_description', id: 1, label: 'Lunch' },
      { kind: 'job', id: 9, label: 'Pro bono audit' }
   ]);
   expect(screen.getByText('Not billable: work type “Lunch”; Job: Pro bono audit is not billable.')).toBeVisible();
});
