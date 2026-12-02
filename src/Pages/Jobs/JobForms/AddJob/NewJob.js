import EntityPicker from '../../../../Components/BillingEntities/EntityPicker';
import React, { useState, useRef } from 'react';
import { Alert, Box } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import DialogFormContext, { useDialogForm } from '../../../../Components/Dialogs/DialogFormContext';
import { editCardFieldsSx } from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';
import { formObjectForJobPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postNewCustomerJob } from '../../../../Services/ApiCalls/PostCalls';
import { useContext } from 'react';
import { context } from '../../../../App';
import NewJobSelections from './FormSubComponents/NewJobSelections';

const initialState = {
   selectedCustomer: null,
   selectedJobDescription: null,
   isQuote: false,
   quoteAmount: '',
   agreedJobAmount: '',
   notes: '',
   isBillable: true
};

export default function NewJob({ customerData, setCustomerData, onSuccess, defaultCustomer = null, hostFooter = false }) {
   const dialogForm = useDialogForm();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = useContext(context).loggedInUser;

   const flight=useRef(false);
   const [busy,setBusy]=useState(false);
   const [postStatus, setPostStatus] = useState(null);
   // Pre-fill the customer when the parent form already knows who the job is for —
   // saves the reviewer from re-picking the customer they just selected outside.
   const [selectedItems, setSelectedItems] = useState({ ...initialState, selectedCustomer: defaultCustomer || null });

   const handleSubmit = async () => {
    if(flight.current)return;
    if (!selectedItems.entityId) { setPostStatus({status:400,message:'Choose a billing business.'}); return; }
      let dataToPost;
      try { dataToPost = formObjectForJobPost(selectedItems, loggedInUser); }
      catch (e) { setPostStatus({ status: 400, message: e.message }); return; }
      flight.current=true;setBusy(true);
      try {
      const postedItem = await postNewCustomerJob(dataToPost, accountID, userID);

      setPostStatus(postedItem);
      if (postedItem.status === 200) {
         const newJob = postedItem.changed?.jobs?.[0] || null;
         resetState(postedItem);
         if (typeof onSuccess === 'function') onSuccess(newJob);
      }
      }catch(e){setPostStatus({status:e.response?.status||500,message:e.response?.data?.message||'Unable to save job. Check the list before retrying.'});}finally{flight.current=false;setBusy(false);}
   };

   const resetState = postedItem => {
      setTimeout(() => setPostStatus(null), 2000);
      setSelectedItems(initialState);
      setCustomerData({ ...customerData, accountJobsList: postedItem.accountJobsList });
   };

   return (
      <>
      <EntityPicker value={selectedItems.entityId} customerId={selectedItems.selectedCustomer?.customer_id} onChange={entityId=>setSelectedItems(prev=>({...prev,entityId}))} />
         <Box>
            {/* The fields are small outlined inputs; editCardFieldsSx keeps their fixed widths inside a narrow dialog. */}
            <Box sx={editCardFieldsSx}>
               <NewJobSelections customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} pageName='newJob' />
            </Box>

            {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
         </Box>
         {/* Only a host that shows this form directly (hostFooter) gets the footer. Embedded in another dialog's picker,
             the footer stays inside this form so Save is never rendered behind the active dialog. A pending save
             disables Save only; Cancel stays available. */}
         <DialogFormContext.Provider value={hostFooter ? dialogForm : null}>
            <FormActions primaryLabel='Save job' primaryType='button' onPrimary={handleSubmit} primaryDisabled={busy} />
         </DialogFormContext.Provider>
      </>
   );
}
