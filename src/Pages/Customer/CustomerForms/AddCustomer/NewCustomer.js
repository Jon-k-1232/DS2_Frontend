import React, { useState, useContext, useRef } from 'react';
import { Stack, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import DialogFormContext, { useDialogForm } from '../../../../Components/Dialogs/DialogFormContext';
import { editCardFieldsSx } from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';
import NameForm from './FormSubComponents/NameForm';
import AddressForm from './FormSubComponents/AddressForm';
import CustomerSettings from './FormSubComponents/CustomerSettings';
import CustomerEntityType from './FormSubComponents/CustomerEntityType';
import { formObjectForCustomerPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postNewCustomer } from '../../../../Services/ApiCalls/PostCalls';
import AddressTypeSelections from './FormSubComponents/AddressTypeSelections';
import RecurringCustomerForm from './FormSubComponents/RecurringCustomerForm';
import { context } from '../../../../App';
import dayjs from 'dayjs';

const initialState = {
   isCommercialCustomer: false,
   recurringAmount: '',
   billingCycle: '',
   customerBusinessName: '',
   customerFirstName: '',
   customerLastName: '',
   customerStreet: '',
   customerCity: '',
   customerState: '',
   customerZip: '',
   customerPhone: '',
   customerEmail: '',
   subscriptionFrequency: null,
   selectedStartDate: dayjs(),
   isCustomerAddressActive: true,
   isCustomerPhysicalAddress: true,
   isCustomerBillingAddress: true,
   isCustomerMailingAddress: true,
   isCustomerActive: true,
   isCustomerBillable: true,
   isCustomerRecurring: false
};

// A client needs a name: first and last for an individual, the company name for a business.
export const nameErrors = ({ isCommercialCustomer, customerBusinessName, customerFirstName, customerLastName }) => {
   const errors = {};
   if (isCommercialCustomer) {
      if (!String(customerBusinessName || '').trim()) errors.customerBusinessName = 'Business name is required.';
   } else {
      if (!String(customerFirstName || '').trim()) errors.customerFirstName = 'First name is required.';
      if (!String(customerLastName || '').trim()) errors.customerLastName = 'Last name is required.';
   }
   return errors;
};

export default function NewCustomer({ customerData, setCustomerData, onSuccess, hostFooter = false }) {
   const dialogForm = useDialogForm();
   const {
      loggedInUser: { accountID, userID }
   } = useContext(context);

   const [postStatus, setPostStatus] = useState(null);
   const [selectedItems, setSelectedItems] = useState(initialState);
   const [submitting, setSubmitting] = useState(false);
   const [attempted, setAttempted] = useState(false);
   const submittingRef = useRef(false);

   const { isCustomerRecurring } = selectedItems;
   // Errors appear after the first save attempt and follow the fields as they are corrected.
   const errors = attempted ? nameErrors(selectedItems) : {};

   const createForm = Component => (
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }}>
         <Component selectedItems={selectedItems} setSelectedItems={setSelectedItems} />
      </Stack>
   );

   const handleSubmit = async () => {
      if (submittingRef.current) return;
      setAttempted(true);
      if (Object.keys(nameErrors(selectedItems)).length) {
         setPostStatus(null);
         return;
      }
      submittingRef.current = true;
      setSubmitting(true);
      setPostStatus(null);
      try {
         const dataToPost = formObjectForCustomerPost(selectedItems, { accountID, userID });
         const postedItem = await postNewCustomer(dataToPost, accountID, userID);
         setPostStatus(postedItem);
         if (postedItem.status === 200) {
            setTimeout(() => setPostStatus(null), 2000);
            setSelectedItems(initialState);
            setAttempted(false);
            setCustomerData({
               ...customerData,
               customersList: postedItem.customersList,
               recurringCustomersList: postedItem.recurringCustomersList
            });
            if (onSuccess) onSuccess(postedItem);
         }
      } catch (error) {
         const message = error?.response?.data?.message || error?.message || 'Unable to save client.';
         setPostStatus({
            status: error?.response?.status || 500,
            message: error?.response ? message : `${message} Check the client list before submitting again.`
         });
      } finally {
         submittingRef.current = false;
         setSubmitting(false);
      }
   };

   return (
      <>
         {/* The fields are small outlined inputs; editCardFieldsSx keeps their fixed widths inside a narrow dialog. */}
         <Stack spacing={3} sx={{ pt: 1, ...editCardFieldsSx }}>
            {createForm(CustomerEntityType)}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }}>
               <NameForm selectedItems={selectedItems} setSelectedItems={setSelectedItems} errors={errors} />
            </Stack>
            {createForm(AddressTypeSelections)}
            {createForm(AddressForm)}
            {createForm(CustomerSettings)}
            {isCustomerRecurring && createForm(RecurringCustomerForm)}

            {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
         </Stack>
         {/* Only a host that shows this form directly (hostFooter) gets the footer. Embedded in another dialog's picker,
             the footer stays inside this form so Save is never rendered behind the active dialog. A pending save
             disables Save only; Cancel stays available so the dialog can be closed and reopened. */}
         <DialogFormContext.Provider value={hostFooter ? dialogForm : null}>
            <FormActions primaryLabel='Save client' primaryType='button' onPrimary={handleSubmit} primaryDisabled={submitting} />
         </DialogFormContext.Provider>
      </>
   );
}
