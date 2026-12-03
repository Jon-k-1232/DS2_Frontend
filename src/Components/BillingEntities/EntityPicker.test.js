import React from 'react';
import { render, screen, act, waitFor } from '@testing-library/react';
import { context } from '../../App';
import EntityPicker from './EntityPicker';
import { entitiesCall } from '../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../Services/ApiCalls/BillingEntitiesCalls', () => ({
   entitiesCall: jest.fn(),
   entityError: e => e.message || 'Unable to load businesses. Please retry.'
}));

const businesses = [
   { billing_entity_id: 1, name: 'JFK & Associates', active: true, is_default: false },
   { billing_entity_id: 2, name: 'Kimmel Financial', active: true, is_default: true }
];
const view = props => (
   <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013, accessLevel: 'admin' } }}>
      <EntityPicker {...props} />
   </context.Provider>
);
const picker = () => screen.getByRole('combobox', { name: /Billing business/ });
const busy = () => picker().closest('[aria-busy]');
const blankOption = () => picker().querySelector('option[value=""]');

beforeEach(() => {
   sessionStorage.clear();
   entitiesCall.mockReset();
});

test('while the business list loads, the blank choice says so and the field is aria-busy', async () => {
   let resolve;
   entitiesCall.mockReturnValue(new Promise(r => { resolve = r; }));
   const onChange = jest.fn();
   render(view({ onChange }));
   expect(blankOption()).toHaveTextContent('Loading businesses…');
   expect(busy()).toHaveAttribute('aria-busy', 'true');
   expect(onChange).not.toHaveBeenCalled();
   await act(async () => resolve({ entities: businesses }));
});

test('once loaded, the blank choice is the normal one and the default business is chosen', async () => {
   entitiesCall.mockResolvedValue({ entities: businesses });
   const onChange = jest.fn();
   render(view({ onChange }));
   await waitFor(() => expect(onChange).toHaveBeenCalledWith(2));
   expect(blankOption()).toHaveTextContent('Choose a business');
   expect(busy()).toHaveAttribute('aria-busy', 'false');
   expect(screen.queryByText('Loading businesses…')).not.toBeInTheDocument();
});

test('the "all" variant reads All businesses once loaded', async () => {
   entitiesCall.mockResolvedValue({ entities: businesses });
   render(view({ all: true, onChange: jest.fn() }));
   await waitFor(() => expect(blankOption()).toHaveTextContent('All businesses'));
});

test('a failed load shows the error with a retry and no loading text', async () => {
   entitiesCall.mockRejectedValue(new Error('Businesses are unavailable.'));
   const onChange = jest.fn();
   render(view({ onChange }));
   expect(await screen.findByText('Businesses are unavailable.')).toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
   expect(screen.queryByText('Loading businesses…')).not.toBeInTheDocument();
   expect(blankOption()).toHaveTextContent('Choose a business');
   expect(busy()).toHaveAttribute('aria-busy', 'false');
   expect(onChange).not.toHaveBeenCalled();
});
