import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BusinessScopePicker } from '..';
import { context } from '../../../App';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));

const business = (billing_entity_id, name, more = {}) => ({ billing_entity_id, name, active: true, is_default: false, ...more });
const few = [business(1, 'Tax', { is_default: true }), business(2, 'Books'), business(3, 'Closed', { active: false })];
const many = [...few, business(4, 'Payroll'), business(5, 'Advisory'), business(6, 'Audit')];

function Harness({ onPick, initial = null, ...props }) {
   const [value, setValue] = useState(initial);
   return <BusinessScopePicker customerId={42} {...props} value={value} onChange={(next, entity) => { onPick?.(next, entity); setValue(next); }} />;
}
const renderPicker = (entities, props) => {
   entitiesCall.mockResolvedValue({ entities });
   return render(<context.Provider value={{ loggedInUser: { accountID: 9001 } }}><Harness {...props} /></context.Provider>);
};
const toggle = async () => within(await screen.findByRole('group', { name: 'Business' }));

beforeEach(() => sessionStorage.clear());

it('toggles between a few businesses, starting on the default and saving a manual choice', async () => {
   const onPick = jest.fn();
   renderPicker(few, { onPick });
   const group = await toggle();
   expect(await group.findByRole('button', { name: 'Tax', pressed: true })).toBeVisible();
   expect(group.getAllByRole('button').map(button => button.textContent)).toEqual(['Tax', 'Books']);
   expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

   fireEvent.click(group.getByRole('button', { name: 'Books' }));
   expect(group.getByRole('button', { name: 'Books', pressed: true })).toBeVisible();
   expect(onPick).toHaveBeenLastCalledWith(2, few[1]);
   expect(sessionStorage.getItem('ds2.business.9001.42')).toBe('2');

   // Clicking the selected business again keeps it.
   onPick.mockClear();
   fireEvent.click(group.getByRole('button', { name: 'Books' }));
   expect(onPick).not.toHaveBeenCalled();
});

it.each([
   ['the remembered business', {}],
   ['the preferred business', { preferredId: 1 }]
])('starts on %s', async (_, props) => {
   sessionStorage.setItem('ds2.business.9001.42', '2');
   renderPicker(few, props);
   const name = props.preferredId ? 'Tax' : 'Books';
   expect(await (await toggle()).findByRole('button', { name, pressed: true })).toBeVisible();
});

it('lets an inactive business be chosen only when allowed', async () => {
   renderPicker(few, { allowInactive: true });
   expect((await toggle()).getByRole('button', { name: 'Closed (inactive)' })).toBeEnabled();
});

it('keeps a selected inactive business visible and a disabled toggle fixed', async () => {
   renderPicker(few, { initial: 3, disabled: true });
   const group = await toggle();
   expect(group.getByRole('button', { name: 'Closed (inactive)', pressed: true })).toBeDisabled();
   expect(group.getByRole('button', { name: 'Tax' })).toBeDisabled();
});

it('keeps the required select, so a form is invalid, until a business is selected', async () => {
   const noDefault = [business(1, 'Tax'), business(2, 'Books')];
   entitiesCall.mockResolvedValue({ entities: noDefault });
   render(<context.Provider value={{ loggedInUser: { accountID: 9001 } }}><form aria-label='Payment'><Harness /></form></context.Provider>);
   await screen.findByRole('option', { name: 'Books' });
   const select = screen.getByRole('combobox', { name: /Business/ });
   expect(select).toBeRequired();
   expect(select).toHaveValue('');
   expect(screen.getByRole('form', { name: 'Payment' }).checkValidity()).toBe(false);
   expect(screen.queryByRole('group', { name: 'Business' })).not.toBeInTheDocument();

   fireEvent.change(select, { target: { value: '2' } });
   expect((await toggle()).getByRole('button', { name: 'Books', pressed: true })).toBeVisible();
   expect(screen.getByRole('form', { name: 'Payment' }).checkValidity()).toBe(true);
});

it('keeps focus on the select after a keyboard selection', async () => {
   const onPick = jest.fn();
   renderPicker([business(1, 'Tax'), business(2, 'Books')], { onPick });
   await screen.findByRole('option', { name: 'Books' });
   const select = screen.getByRole('combobox', { name: /Business/ });
   act(() => select.focus());

   // jsdom does not move a native select on arrow keys, so the change it causes is fired directly.
   fireEvent.keyDown(select, { key: 'ArrowDown' });
   fireEvent.change(select, { target: { value: '2' } });
   expect(onPick).toHaveBeenLastCalledWith(2, expect.objectContaining({ name: 'Books' }));
   expect(select).toHaveFocus();
   expect(select).toHaveValue('2');

   // Further choices stay possible, and leaving the field does not swap the control.
   fireEvent.change(select, { target: { value: '1' } });
   expect(select).toHaveFocus();
   act(() => select.blur());
   expect(screen.getByRole('combobox', { name: /Business/ })).toBe(select);
   expect(screen.queryByRole('group', { name: 'Business' })).not.toBeInTheDocument();
});

it('keeps the toggle to the toolbar width', async () => {
   renderPicker(few);
   expect((await screen.findByRole('group', { name: 'Business' })).parentElement).toHaveStyle({ width: '260px', maxWidth: '100%' });
});

it('uses a select without helper text above four active businesses', async () => {
   renderPicker(many);
   await screen.findByRole('option', { name: 'Audit' });
   await waitFor(() => expect(screen.getByRole('combobox', { name: /Business/ })).toHaveValue('1'));
   expect(screen.queryByRole('group', { name: 'Business' })).not.toBeInTheDocument();
   expect(screen.queryByText('Choose the business receiving this work or payment.')).not.toBeInTheDocument();
});

it('uses a select for all businesses and chooses none by itself', async () => {
   const onPick = jest.fn();
   renderPicker(few, { all: true, onPick });
   await screen.findByRole('option', { name: 'Books' });
   expect(screen.getByRole('combobox', { name: /Business/ })).toHaveValue('');
   expect(screen.getByRole('option', { name: 'All businesses' })).toBeInTheDocument();
   expect(screen.queryByRole('group', { name: 'Business' })).not.toBeInTheDocument();
   expect(screen.queryByText('Balances are kept separately for each business.')).not.toBeInTheDocument();
   expect(onPick).not.toHaveBeenCalled();
});
