import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import NewJobSelections from './NewJobSelections';

jest.mock('../../../../../Components/Lookups/CustomerPicker', () => () => null);

const customerData = {
   jobCategoriesList: {
      activeJobCategoriesData: {
         activeJobCategories: [
            { customer_job_category_id: 7, customer_job_category: 'Tax' },
            { customer_job_category_id: 5, customer_job_category: 'Audit' }
         ]
      }
   },
   jobTypesList: {
      activeJobTypesData: {
         jobTypesData: [
            { job_type_id: 2, job_description: 'Zeta Return', customer_job_category_id: 7 },
            { job_type_id: 1, job_description: 'Alpha Return', customer_job_category_id: 7 },
            { job_type_id: 3, job_description: 'Review', customer_job_category_id: 5 }
         ]
      }
   }
};

const blank = { selectedCustomer: null, selectedJobDescription: null, isQuote: false, quoteAmount: '', agreedJobAmount: '', isJobComplete: false, notes: '', isBillable: true };

let latest;
const Harness = ({ initial, data = customerData }) => {
   const [selectedItems, setSelectedItems] = useState({ ...blank, ...initial });
   latest = selectedItems;
   return <NewJobSelections customerData={data} selectedItems={selectedItems} setSelectedItems={setSelectedItems} />;
};

const clearField = label => fireEvent.change(screen.getByLabelText(label), { target: { value: '' } });
const choose = (label, name) => {
   open(label);
   fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name }));
};

const open = label => fireEvent.keyDown(screen.getByLabelText(label), { key: 'ArrowDown' });
const optionNames = () => within(screen.getByRole('listbox')).getAllByRole('option').map(option => option.textContent);

test('an active saved job type shows selected, with its category', () => {
   render(<Harness initial={{ selectedJobDescription: customerData.jobTypesList.activeJobTypesData.jobTypesData[1] }} />);
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return');
   expect(screen.getByLabelText('Filter Job Types By Category')).toHaveValue('Tax');
});

test('a deactivated saved job type stays selected, labelled inactive, and is not wiped', () => {
   const saved = { job_type_id: 99, job_description: 'Old Return', customer_job_category_id: 7, is_job_type_active: false };
   render(<Harness initial={{ selectedJobDescription: saved }} />);
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Old Return (inactive)');
   expect(latest.selectedJobDescription).toBe(saved);
   open('Type Of Job');
   expect(optionNames()).toEqual(['Zeta Return', 'Alpha Return', 'Old Return (inactive)']);
});

test('on Add, clearing the category drops the chosen type and says to choose a category first', () => {
   render(<Harness />);
   choose('Filter Job Types By Category', 'Tax');
   choose('Type Of Job', 'Alpha Return');
   expect(latest.selectedJobDescription.job_type_id).toBe(1);

   clearField('Filter Job Types By Category');

   expect(latest.selectedJobDescription).toBeNull();
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('');
   open('Type Of Job');
   expect(screen.getByText('Choose a category first')).toBeInTheDocument();
});

test('switching the category drops a type that belongs to the old one', () => {
   render(<Harness />);
   choose('Filter Job Types By Category', 'Tax');
   choose('Type Of Job', 'Alpha Return');

   choose('Filter Job Types By Category', 'Audit');

   expect(latest.selectedJobDescription).toBeNull();
   open('Type Of Job');
   expect(optionNames()).toEqual(['Review']);
});

test('on Edit, clearing only the type keeps the saved category, and an untouched edit keeps the saved type', () => {
   const saved = customerData.jobTypesList.activeJobTypesData.jobTypesData[1];
   render(<Harness initial={{ selectedJobDescription: saved }} />);
   expect(latest.selectedJobDescription).toBe(saved);

   clearField('Type Of Job');

   expect(latest.selectedJobDescription).toBeNull();
   expect(screen.getByLabelText('Filter Job Types By Category')).toHaveValue('Tax');
   open('Type Of Job');
   expect(optionNames()).toEqual(['Zeta Return', 'Alpha Return']);
});

test('a list that arrives after the record replaces the inactive stand-in, and other edits survive', () => {
   const saved = { job_type_id: 1, job_description: 'Alpha Return', customer_job_category_id: 7, customer_job_category: 'Tax' };
   const empty = { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories: [] } }, jobTypesList: { activeJobTypesData: { jobTypesData: [] } } };
   const { rerender } = render(<Harness initial={{ selectedJobDescription: { ...saved, is_job_type_active: false } }} data={empty} />);
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return (inactive)');
   expect(screen.getByLabelText('Filter Job Types By Category')).toHaveValue('');
   fireEvent.change(screen.getByLabelText('Job Notes'), { target: { value: 'typed before the lists loaded' } });

   rerender(<Harness initial={{ selectedJobDescription: { ...saved, is_job_type_active: false } }} data={customerData} />);

   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Alpha Return');
   expect(screen.getByLabelText('Filter Job Types By Category')).toHaveValue('Tax');
   expect(screen.getByLabelText('Job Notes')).toHaveValue('typed before the lists loaded');
   expect(latest.notes).toBe('typed before the lists loaded');
});

test('a saved job type whose category is not in the list stays selected, and the category list is not changed', () => {
   const saved = { job_type_id: 99, job_description: 'Old Return', customer_job_category_id: 42, customer_job_category: 'Legacy', is_job_type_active: false };
   render(<Harness initial={{ selectedJobDescription: saved }} />);
   expect(screen.getByLabelText('Type Of Job')).toHaveValue('Old Return (inactive)');
   expect(latest.selectedJobDescription).toBe(saved);
   open('Filter Job Types By Category');
   expect(optionNames()).toEqual(['Tax', 'Audit']);
});

test('with no category chosen the job type list says to choose a category first', () => {
   render(<Harness />);
   open('Type Of Job');
   expect(screen.getByText('Choose a category first')).toBeInTheDocument();
   expect(screen.queryByText('No options')).not.toBeInTheDocument();
});

test('categories and job types keep the order they were given in', () => {
   render(<Harness />);
   open('Filter Job Types By Category');
   expect(optionNames()).toEqual(['Tax', 'Audit']);
   fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Tax' }));
   open('Type Of Job');
   expect(optionNames()).toEqual(['Zeta Return', 'Alpha Return']);
});
