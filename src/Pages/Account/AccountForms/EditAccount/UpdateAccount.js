import { useContext, useEffect, useState } from 'react';
import { Stack, Button, Alert, TextField, Autocomplete, Box, Input } from '@mui/material';
import { putUpdateAccount } from '../../../../Services/ApiCalls/PutCalls';
import { fetchAccountInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../../App';

const TYPE_OPTIONS = ['Business', 'Individual'];
const TEMPLATE_OPTIONS = { template_one: 'Template One' };

const blank = value => (value === null || value === undefined ? '' : String(value));
// Stored values are lower-case ('business', 'template_one'); older rows may be capitalized.
const typeLabel = value => TYPE_OPTIONS.find(option => option.toLowerCase() === blank(value).trim().toLowerCase()) || null;
const templateLabel = value => TEMPLATE_OPTIONS[blank(value).trim().toLowerCase()] || null;
const templateValue = label => Object.keys(TEMPLATE_OPTIONS).find(key => TEMPLATE_OPTIONS[key] === label) || null;

/** The form's view of the saved account row. */
export const fromAccount = account => ({
   accountName: blank(account.account_name),
   accountType: typeLabel(account.account_type),
   accountStatement: blank(account.account_statement),
   accountInterestStatement: blank(account.account_interest_statement),
   template: templateLabel(account.account_invoice_template_option),
   interestForInvoices: blank(account.account_invoice_interest_rate)
});

// Saved 1.50 and typed 1.5 are the same rate. Blank (no rate) is never the same as 0.
const sameRate = (a, b) => {
   const left = blank(a).trim();
   const right = blank(b).trim();
   if (left === '' || right === '') return left === right;
   return Number(left) === Number(right);
};

/**
 * Only the fields the user changed, in the server's column names. An empty picker is never sent
 * (it used to arrive as the text "null"), and an unchanged field is never rewritten.
 */
export const changedFields = (saved, edited) => {
   const out = {};
   if (edited.accountName.trim() !== saved.accountName.trim()) out.account_name = edited.accountName.trim();
   if (edited.accountType && edited.accountType !== saved.accountType) out.account_type = edited.accountType.toLowerCase();
   if (edited.accountStatement !== saved.accountStatement) out.account_statement = edited.accountStatement;
   if (edited.accountInterestStatement !== saved.accountInterestStatement) out.account_interest_statement = edited.accountInterestStatement;
   if (edited.template && edited.template !== saved.template) out.account_invoice_template_option = templateValue(edited.template);
   if (!sameRate(saved.interestForInvoices, edited.interestForInvoices)) {
      const text = String(edited.interestForInvoices).trim();
      out.account_invoice_interest_rate = text === '' ? null : Number(text);
   }
   return out;
};

export const validationError = edited => {
   if (!edited.accountName.trim()) return 'Business name is required.';
   const rate = String(edited.interestForInvoices).trim();
   if (rate !== '' && (!Number.isFinite(Number(rate)) || Number(rate) < 0 || Number(rate) > 100)) return 'Interest rate must be a percentage from 0 to 100.';
   return null;
};

export default function UpdateAccount() {
   const { accountID, userID, token } = useContext(context).loggedInUser || {};
   const [postStatus, setPostStatus] = useState(null);
   const [saved, setSaved] = useState(null);
   const [accountData, setAccountData] = useState(null);
   const [loadError, setLoadError] = useState(null);
   const [saving, setSaving] = useState(false);
   const [logoPreview, setLogoPreview] = useState(null);

   const load = async (isCancelled = () => false) => {
      setLoadError(null);
      const response = await fetchAccountInformation(accountID, userID, token);
      const account = response?.account?.accountData;
      if (isCancelled()) return;
      if (!account) {
         setLoadError('The current account settings did not load, so nothing can be saved yet. Reload the page to try again.');
         return;
      }
      const values = fromAccount(account);
      setSaved(values);
      setAccountData(values);
   };

   useEffect(() => {
      if (!accountID || !userID) return undefined;
      let cancelled = false;
      load(() => cancelled);
      return () => {
         cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, token]);

   const updateAccountData = (key, value) => setAccountData(prev => ({ ...prev, [key]: value }));

   const handleSubmit = async () => {
      if (!saved || !accountData) return;
      const invalid = validationError(accountData);
      if (invalid) {
         setPostStatus({ status: 400, message: invalid });
         return;
      }
      const changes = changedFields(saved, accountData);
      if (!Object.keys(changes).length) {
         setPostStatus({ status: 200, message: 'Nothing changed, so nothing was saved.' });
         return;
      }
      setSaving(true);
      try {
         const postedItem = await putUpdateAccount(changes, token);
         setPostStatus(postedItem?.status === 200 ? { status: 200, message: 'Account settings saved.' } : postedItem);
         if (postedItem?.status === 200) await load();
      } catch (error) {
         setPostStatus({ status: error?.response?.status || 500, message: error?.response?.data?.message || 'Account settings were not saved.' });
      } finally {
         setSaving(false);
      }
   };

   const handleFileChange = e => {
      if (!e.target.files?.[0]) return;
      setLogoPreview(URL.createObjectURL(e.target.files[0]));
   };

   if (loadError) return <Alert severity='error'>{loadError}</Alert>;
   if (!accountData) return <Alert severity='info'>Loading the current account settings…</Alert>;

   return (
      <Stack spacing={3} sx={{ '& > *': { marginBottom: 2 } }}>
         {/* `saving` stays true through the post-save reload, so nothing typed now is wiped by it. */}
         <TextField size='small' sx={{ width: 350 }} label='Business Name' variant='standard' disabled={saving} value={accountData.accountName} onChange={e => updateAccountData('accountName', e.target.value)} />
         <Autocomplete
            size='small'
            sx={{ width: 350 }}
            options={TYPE_OPTIONS}
            disabled={saving}
            renderInput={params => <TextField {...params} label='Account Type' variant='standard' />}
            value={accountData.accountType}
            onChange={(e, newValue) => updateAccountData('accountType', newValue)}
         />
         <TextField
            size='small'
            sx={{ width: 350 }}
            label='Statement To Appear On Invoices'
            variant='standard'
            disabled={saving}
            value={accountData.accountStatement}
            onChange={e => updateAccountData('accountStatement', e.target.value)}
         />
         <TextField
            size='small'
            sx={{ width: 350 }}
            label='Interest Statement To Appear On Invoices'
            variant='standard'
            disabled={saving}
            value={accountData.accountInterestStatement}
            onChange={e => updateAccountData('accountInterestStatement', e.target.value)}
         />
         <TextField
            size='small'
            sx={{ width: 350 }}
            variant='standard'
            label='Interest Rate On Unpaid Invoices'
            type='number'
            disabled={saving}
            value={accountData.interestForInvoices}
            onChange={e => updateAccountData('interestForInvoices', e.target.value)}
            helperText='Insert percentage, e.g., 1.5'
         />
         <Autocomplete
            size='small'
            sx={{ width: 350 }}
            options={Object.values(TEMPLATE_OPTIONS)}
            disabled={saving}
            renderInput={params => <TextField {...params} label='Template' variant='standard' />}
            value={accountData.template}
            onChange={(e, newValue) => updateAccountData('template', newValue)}
         />

         <Box>
            <Button color='primary' component='label' htmlFor='upload-logo' disabled={saving}>
               Upload Logo
               <Input sx={{ display: 'none' }} id='upload-logo' type='file' accept='.jpeg, .jpg, .png' disabled={saving} onChange={handleFileChange} />
            </Button>
         </Box>

         <Box>{logoPreview && <img src={logoPreview} alt='logo preview' style={{ width: '100px', height: '100px', border: '1px solid #02ab55', borderRadius: '10px' }} />}</Box>

         <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flexDirection: 'column' }}>
            <Button onClick={handleSubmit} disabled={saving}>
               Submit
            </Button>
            {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
         </Box>
      </Stack>
   );
}
