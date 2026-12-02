import React, { useState, useRef, useEffect, useLayoutEffect, useContext } from 'react';
import { Stack, Button, Alert, Box } from '@mui/material';
import NameForm from '../CustomerForms/AddCustomer/FormSubComponents/NameForm';
import { nameErrors, nameRequiredMessage } from '../CustomerForms/AddCustomer/NewCustomer';
import AddressForm from '../CustomerForms/AddCustomer/FormSubComponents/AddressForm';
import CustomerSettings from '../CustomerForms/AddCustomer/FormSubComponents/CustomerSettings';
import CustomerEntityType from '../CustomerForms/AddCustomer/FormSubComponents/CustomerEntityType';
import { formObjectForCustomerPost } from '../../.././Services/SharedPostObjects/SharedPostObjects';
import { putEditCustomer } from '../../.././Services/ApiCalls/PutCalls';
import { deleteCustomer } from '../../../Services/ApiCalls/DeleteCalls';
import AddressTypeSelections from '../CustomerForms/AddCustomer/FormSubComponents/AddressTypeSelections';
import RecurringCustomerForm from '../CustomerForms/AddCustomer/FormSubComponents/RecurringCustomerForm';
import { context } from '../../../App';
import dayjs from 'dayjs';
import { savedDay } from '../../../Components/Design/gridFormatters';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import cancelBack from '../CustomerForms/cancelBack';
import LoadError from '../../../Components/LoadError';
import ConfirmDialog from '../../../Components/Dialogs/ConfirmDialog';
import FormActions from '../../../Components/Design/FormActions';

const initialState = {
   recurringCustomerID: '',
   customerID: '',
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
   subscriptionFrequency: 'Monthly',
   selectedStartDate: dayjs(),
   isCustomerAddressActive: true,
   isCustomerPhysicalAddress: true,
   isCustomerBillingAddress: true,
   isCustomerMailingAddress: true,
   isCustomerActive: true,
   isCustomerBillable: true,
   isCustomerRecurring: false
};

const sharedContactFields = customerContactInformation => {
   // Prefer separately-stored first/last name fields if the profile ever
   // provides them directly (customers only stores a single combined
   // customer_name today, so this branch is currently always skipped —
   // but it's the correct, lossless source the moment it exists).
   let firstName;
   let lastName;
   if (customerContactInformation.customer_first_name != null || customerContactInformation.customer_last_name != null) {
      firstName = customerContactInformation.customer_first_name || '';
      lastName = customerContactInformation.customer_last_name || '';
   } else {
      const customerName = customerContactInformation.customer_name || '';
      // Split on the LAST space instead of the first — a multi-word FIRST
      // name ("Mary Ann Smith" -> first "Mary Ann", last "Smith")
      // round-trips intact instead of being truncated to its first word.
      // This is the mirror image of a multi-word LAST name (single-word
      // first, multi-word last), which splitting on the first space
      // already handles correctly. A name that is multi-word on BOTH
      // sides can't be split unambiguously either way without a stored
      // first/last field (see the branch above).
      const lastSpaceIndex = customerName.lastIndexOf(' ');
      if (lastSpaceIndex === -1) {
         firstName = customerName;
         lastName = '';
      } else {
         firstName = customerName.slice(0, lastSpaceIndex);
         lastName = customerName.slice(lastSpaceIndex + 1);
      }
   }

   return {
      ...initialState,
      accountID: customerContactInformation.account_id,
      customerBusinessName: customerContactInformation.business_name,
      createdAt: customerContactInformation.created_at,
      createdByUserID: customerContactInformation.created_by_user_id,
      customerCity: customerContactInformation.customer_city,
      customerEmail: customerContactInformation.customer_email,
      customerID: customerContactInformation.customer_id,
      customerInfoID: customerContactInformation.customer_info_id,
      customerFirstName: firstName,
      customerLastName: lastName,
      customerPhone: customerContactInformation.customer_phone,
      customerState: customerContactInformation.customer_state,
      customerStreet: customerContactInformation.customer_street,
      customerZip: customerContactInformation.customer_zip,
      displayName: customerContactInformation.display_name,
      isCustomerBillable: customerContactInformation.is_billable,
      isCommercialCustomer: customerContactInformation.is_commercial_customer,
      isCustomerActive: customerContactInformation.is_customer_active,
      isCustomerBillingAddress: customerContactInformation.is_customer_billing_address,
      isCustomerMailingAddress: customerContactInformation.is_customer_mailing_address,
      isCustomerPhysicalAddress: customerContactInformation.is_customer_physical_address,
      isCustomerAddressActive: customerContactInformation.is_this_address_active
   };
};

export default function EditCustomerProfile({ profileData, initialContact, entityId, setCallProfileData, customerData, setCustomerData }) {
   const navigate = useNavigate();
   const redirectTimer = useRef(null);
   useEffect(() => () => clearTimeout(redirectTimer.current), []);
   const { customerId } = useParams();
   const { search } = useLocation();
   const {
      loggedInUser,
      loggedInUser: { accountID, userID }
   } = useContext(context);

   const [saving, setSaving] = useState(false);
   const [postStatus, setPostStatus] = useState(null);
   const record = profileData?.status === 200 ? profileData.customerData?.customerData : null;
   const contact = initialContact || record;
   const [selectedItems, setSelectedItems] = useState(() => contact ? sharedContactFields(contact) : initialState);
   const [confirmingDelete, setConfirmingDelete] = useState(false);
   const [attempted, setAttempted] = useState(false);

   const { isCustomerRecurring } = selectedItems;
   // Name errors appear after the first save attempt and follow the fields as they are corrected.
   const errors = attempted ? nameErrors(selectedItems) : {};
   const clientName =
      selectedItems.displayName || selectedItems.customerBusinessName || [selectedItems.customerFirstName, selectedItems.customerLastName].filter(Boolean).join(' ') || 'this client';

   useEffect(() => {
      if (!contact) navigate('/clients');
   }, [contact, navigate]);

   // Replace only business-specific fields before the new selection can be edited or submitted.
   useLayoutEffect(() => {
      if (!record) return;
      setSelectedItems(previous => ({
         ...previous,
         billOnDate: record.bill_on_date,
         endDate: record.end_date,
         isCustomerRecurring: record.is_recurring || false,
         recurringAmount: record.recurring_bill_amount ?? '',
         startDate: record.start_date,
         subscriptionFrequency: record.subscription_frequency || 'Monthly',
         selectedStartDate: record.start_date ? savedDay(record.start_date) : dayjs(record.start_date),
         billingCycle: record.bill_on_date,
         recurringCustomerID: record.recurring_customer_id
      }));
   }, [record, entityId]);

   const createForm = (Component, props) => (
      <Component selectedItems={selectedItems} setSelectedItems={setSelectedItems} {...props} />
   );

   const handleSubmit = async () => {
      clearTimeout(redirectTimer.current);
      if (!record || !entityId) return;
      setAttempted(true);
      if (Object.keys(nameErrors(selectedItems)).length) {
         setPostStatus({ status: 400, message: nameRequiredMessage });
         return;
      }
      // An unreadable saved start date, or a half-typed one, is never sent. A cleared picker (null) sends none.
      if (selectedItems.isCustomerRecurring && selectedItems.selectedStartDate && !selectedItems.selectedStartDate.isValid()) {
         setPostStatus({ status: 400, message: 'Select a valid start date.' });
         return;
      }
      const dataToPost = formObjectForCustomerPost({ ...selectedItems, entityId }, loggedInUser);
      let postedItem;
      setSaving(true);
      try {
         postedItem = await putEditCustomer(dataToPost, accountID, userID);
      } catch (error) {
         setPostStatus({
            status: error.response?.status || 500,
            message: error.response?.data?.message || error.message || 'An error occurred while updating the client.'
         });
         return;
      } finally {
         setSaving(false);
      }
      handleApiResponse(postedItem);
   };
   const handleDeletionSubmit = async () => {
      const postedItem = await deleteCustomer(selectedItems.customerID, accountID, userID);
      handleApiResponse(postedItem, true);
   };

   const handleApiResponse = async (postedItem, deleteCustomer) => {
      setPostStatus(postedItem);

      if (postedItem.status === 200) {
         // Causes the parent useEffect to run and update the profile data object
         setCallProfileData(new Date());
         setCustomerData({ ...customerData, customersList: postedItem.customersList });

         const goToNextPage = () => {
            if (deleteCustomer || !customerId) navigate('/clients');
            else navigate(`/clients/${customerId}${selectedItems.isCustomerActive ? '/statements' : ''}${search}`);
         };

         // Deactivation warnings (open balance / unbilled work) need to
         // actually be readable — navigating away in the same tick they
         // appear, as the code below used to for every successful save, meant
         // they were never seen.
         const hasWarnings = Array.isArray(postedItem.warnings) && postedItem.warnings.length > 0;
         if (hasWarnings) {
            redirectTimer.current = setTimeout(() => {
               goToNextPage();
            }, 4000);
         } else {
            setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
            goToNextPage();
         }
      }
   };

   return (
      <>
         <Stack useFlexGap spacing={3}>
            {createForm(CustomerEntityType)}
            {createForm(NameForm, { errors })}
            {createForm(AddressTypeSelections)}
            {createForm(AddressForm)}
            {record ? createForm(CustomerSettings) : profileData ? (
               <LoadError message={profileData.message || 'Unable to load client settings.'} onRetry={() => setCallProfileData(new Date())} />
            ) : <div role='status'>Loading client settings…</div>}
            {record && isCustomerRecurring && createForm(RecurringCustomerForm, { showBusinessPicker: false })}
            <Box>{postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}</Box>
            {Array.isArray(postStatus?.warnings) && postStatus.warnings.length > 0 && (
               <Box>
                  <Alert severity='info'>
                     {postStatus.warnings.map((warning, index) => (
                        <div key={index}>{warning}</div>
                     ))}
                  </Alert>
               </Box>
            )}
            <FormActions
               busy={saving}
               onCancel={() => cancelBack(navigate, customerId ? `/clients/${customerId}${search}` : '/clients')}
               primaryLabel='Save client'
               primaryType='button'
               onPrimary={handleSubmit}
               primaryDisabled={!record || !entityId}
               extra={<Button variant='outlined' color='error' onClick={() => setConfirmingDelete(true)}>Delete client</Button>}
            />
         </Stack>
         {confirmingDelete && (
            <ConfirmDialog
               title='Delete client'
               description={`Delete ${clientName}? This cannot be undone.`}
               confirmLabel='Delete client'
               onCancel={() => setConfirmingDelete(false)}
               onConfirm={() => {
                  setConfirmingDelete(false);
                  handleDeletionSubmit();
               }}
            />
         )}
      </>
   );
}
