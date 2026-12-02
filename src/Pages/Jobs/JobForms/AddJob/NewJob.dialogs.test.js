import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { context } from '../../../../App';
import { postNewCustomerJob } from '../../../../Services/ApiCalls/PostCalls';
import GeneralDialog from '../../../../Components/Dialogs/GeneralDialog';
import AutoCompleteWithDialog from '../../../../Components/Dialogs/AutoCompleteWithDialog';
import NewJob from './NewJob';

jest.mock('../../../../App', () => ({ context: require('react').createContext({}) }));
jest.mock('../../../../Services/ApiCalls/PostCalls', () => ({ postNewCustomerJob: jest.fn() }));

const customerData = {
   customersList: { activeCustomerData: { activeCustomers: [] } },
   jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [{ customer_job_category_id: 5, customer_job_category: 'Tax' }] } },
   jobTypesList: { activeJobTypesData: { jobTypesData: [{ job_type_id: 4, job_description: 'Audit', customer_job_category_id: 5 }] } }
};
const saved = { status: 200, message: 'Job saved.', accountJobsList: {}, changed: { jobs: [{ customer_job_id: 77, job_description: 'Audit' }] } };

const choose = (scope, label, option) => {
   fireEvent.keyDown(within(scope).getByRole('combobox', { name: label }), { key: 'ArrowDown' });
   fireEvent.click(screen.getByRole('option', { name: option }));
};
const withUser = children => <context.Provider value={{ loggedInUser: { accountID: 9001, userID: 90013 } }}>{children}</context.Provider>;

beforeEach(() => jest.clearAllMocks());

test('added from another dialog (Add time), Save job sits in the active job dialog and saves the job', async () => {
   postNewCustomerJob.mockResolvedValue(saved);
   const onAdded = jest.fn();
   function AddTime() {
      const [jobDialogOpen, setJobDialogOpen] = useState(false);
      return (
         <GeneralDialog dialogTitle='Add time' openDialogWindow>
            <button type='button' onClick={() => setJobDialogOpen(true)}>Open job dialog</button>
            <AutoCompleteWithDialog
               dialogTitle='New Job'
               dialogOpen={jobDialogOpen}
               setDialogOpen={setJobDialogOpen}
               onAdded={onAdded}
               autoCompleteProps={{ autoCompleteLabel: 'Job', autoCompleteOptionsList: [], onChangeKey: 'selectedJob', optionLabelProperty: 'job_description', valueTestProperty: 'customer_job_id', addedOptionLabel: 'Add New Job', selectedOption: null, handleAutocompleteChange: () => {} }}
            >
               <NewJob customerData={customerData} setCustomerData={() => {}} />
            </AutoCompleteWithDialog>
         </GeneralDialog>
      );
   }
   render(withUser(<AddTime />));
   const outer = await screen.findByRole('dialog', { name: 'Add time' });
   fireEvent.click(within(outer).getByRole('button', { name: 'Open job dialog' }));

   const dialogs = await screen.findAllByRole('dialog', { hidden: true });
   const inner = dialogs.find(dialog => dialog !== outer && within(dialog).queryByText('New Job'));
   expect(inner).toBeDefined();
   await within(inner).findByDisplayValue('Fixture Tax');

   // The outer dialog keeps its own Cancel and has no Save job; the active dialog has both.
   expect(within(outer).queryByRole('button', { name: 'Save job', hidden: true })).toBeNull();
   expect(within(outer).getByRole('button', { name: 'Cancel', hidden: true })).toBeInTheDocument();
   const save = within(inner).getByRole('button', { name: 'Save job' });
   expect(within(inner).getByRole('button', { name: 'Cancel' })).toBeEnabled();
   // One footer, Cancel then Save job, in the job dialog's DialogActions.
   const innerActions = inner.querySelector('.MuiDialogActions-root');
   expect(within(innerActions).getAllByRole('button').map(button => button.textContent)).toEqual(['Cancel', 'Save job']);
   expect(innerActions).toContainElement(save);
   expect(inner.querySelector('.MuiDialogContent-root')).not.toContainElement(save);

   choose(inner, 'Filter job types by category', 'Tax');
   choose(inner, 'Type of job', 'Audit');
   fireEvent.click(save);

   await waitFor(() => expect(onAdded).toHaveBeenCalledWith(saved.changed.jobs[0]));
   expect(postNewCustomerJob).toHaveBeenCalledTimes(1);
   expect(postNewCustomerJob.mock.calls[0][0].isBillable).toBe(true);
   await waitFor(() => expect(screen.queryByText('New Job')).not.toBeInTheDocument());
   expect(screen.getByRole('dialog', { name: 'Add time' })).toBeInTheDocument();
});

test('shown directly by a host dialog, the footer is the host footer and Cancel stays available while a save is pending', async () => {
   let finish;
   postNewCustomerJob.mockReturnValue(new Promise(resolve => { finish = resolve; }));
   const close = jest.fn();
   render(withUser(
      <GeneralDialog dialogTitle='Add client job' openDialogWindow onClose={close}>
         <NewJob customerData={customerData} setCustomerData={() => {}} />
      </GeneralDialog>
   ));
   const dialog = await screen.findByRole('dialog', { name: 'Add client job' });
   await within(dialog).findByDisplayValue('Fixture Tax');
   choose(dialog, 'Filter job types by category', 'Tax');
   choose(dialog, 'Type of job', 'Audit');

   const save = within(dialog).getByRole('button', { name: 'Save job' });
   const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
   expect(save.closest('.MuiDialogActions-root')).not.toBeNull();
   expect(within(dialog).getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);

   fireEvent.click(save);
   fireEvent.click(save);
   expect(postNewCustomerJob).toHaveBeenCalledTimes(1);
   expect(save).toBeDisabled();
   expect(cancel).toBeEnabled();
   fireEvent.click(cancel);
   expect(close).toHaveBeenCalledTimes(1);
   await act(async () => finish(saved));
});
