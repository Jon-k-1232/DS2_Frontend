import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { context } from '../../App';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';
import EntityReviewPage from './EntityReviewPage';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));

test('a failed first load reports no counts or cleared queue, and Retry shows the assignments', async () => {
   let offline = true;
   entitiesCall.mockImplementation(async path => {
      if (!path?.startsWith('/review?')) return { entities: [] };
      if (offline) throw new Error('Review unavailable');
      return { reviews: [{ review_id: 7, raw_entity: 'Recovered spelling', sourceHash: 'h', source: {} }], totalCount: 1 };
   });
   render(
      <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
         <EntityReviewPage />
      </context.Provider>
   );
   expect(await screen.findByRole('alert')).toHaveTextContent('Business assignments could not be loaded. Review unavailable');
   expect(screen.queryByText(/entries need an explicit business/)).not.toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Needing assignment' })).not.toBeInTheDocument();
   expect(screen.queryByText('No business assignments need review.')).not.toBeInTheDocument();
   expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();

   offline = false;
   fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

   expect(await screen.findByText('Recovered spelling')).toBeInTheDocument();
   expect(await screen.findByRole('option', { name: 'Choose a business' })).toBeInTheDocument();
   expect(screen.queryByRole('option', { name: 'All businesses' })).not.toBeInTheDocument();
   expect(screen.getByText(/entries need an explicit business/)).toBeInTheDocument();
   expect(screen.getByRole('group', { name: 'Needing assignment' })).toHaveTextContent('1');
   expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});

test('resolving the only item on the last page returns to the remaining assignments', async () => {
   let resolved = false;
   entitiesCall.mockImplementation(async (path, method) => {
      if (method === 'post') { resolved = true; return {}; }
      if (!path) return { entities: [{ billing_entity_id: 1, name: 'Tax', active: true }] };
      const last = path.endsWith('offset=25');
      const row = { review_id: last ? 26 : 1, raw_entity: last ? 'Last assignment' : 'First assignment', source: {} };
      return { reviews: last && resolved ? [] : [row], totalCount: resolved ? 25 : 26 };
   });
   render(<context.Provider value={{ loggedInUser: { accessLevel: 'admin' } }}><EntityReviewPage /></context.Provider>);
   await screen.findByText('First assignment');
   fireEvent.click(screen.getByRole('button', { name: 'Next' }));
   await screen.findByText('Last assignment');
   await screen.findByRole('option', { name: 'Tax' });
   fireEvent.change(screen.getByLabelText(/Assign billing business/), { target: { value: '1' } });
   fireEvent.change(screen.getByLabelText('Reason for assignment'), { target: { value: 'Verified' } });
   fireEvent.click(screen.getByRole('button', { name: 'Save assignment' }));
   expect(await screen.findByText('First assignment')).toBeVisible();
   expect(screen.getByText('Showing 1–25.')).toBeVisible();
   expect(screen.queryByText('No business assignments need review.')).not.toBeInTheDocument();
});
