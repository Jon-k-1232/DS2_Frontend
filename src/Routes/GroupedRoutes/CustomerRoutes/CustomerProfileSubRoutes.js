import { entitiesCall, entityError } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import React, { useEffect, useState, useContext, useMemo, useRef } from 'react';
import { Alert, Box, Paper, Tab, Tabs, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useLocation, useNavigate, useParams, useSearchParams, Routes, Route, Link, Navigate } from 'react-router-dom';
import LoadError from '../../../Components/LoadError';
import { fetchCustomerProfileInformation } from '../../../Services/ApiCalls/FetchCalls';
import CustomerProfile from '../../../Pages/Customer/CustomerProfile/CustomerProfile';
import CustomerProfileInvoices from '../../../Pages/Customer/CustomerProfile/CustomerProfileInvoices';
import CustomerProfileTransactions from '../../../Pages/Customer/CustomerProfile/CustomerProfileTransactions';
import CustomerProfileJobs from '../../../Pages/Customer/CustomerProfile/CustomerProfileJobs';
import EditCustomerProfile from '../../../Pages/Customer/CustomerProfile/EditCustomerProfile';
import CustomerRetainers from '../../../Pages/Customer/CustomerProfile/CustomerRetainers';
import CustomerProfilePayments from '../../../Pages/Customer/CustomerProfile/CustomerProfilePayments';
import CustomerProfileAIAudit from '../../../Pages/Customer/CustomerProfile/CustomerProfileAIAudit';
import CustomerProfileAuditRecord from '../../../Pages/Customer/CustomerProfile/CustomerProfileAuditRecord';
import CustomerProfileExplain from '../../../Pages/Customer/CustomerProfile/CustomerProfileExplain';
import scopeProfile from '../../../Pages/Customer/CustomerProfile/scopeProfile';
import { canExplainAccount } from '../../../Pages/Customer/CustomerProfile/explainText';
import AuditRecordProtectedAccess, { canAccessAuditRecord } from '../../AuditRecordProtectedAccess';
import AuditorProtectedAccessRoute, { accountAuditRunHint, canAccessAccountAudit } from '../../AuditorProtectedAccess';
import { validId } from '../../routePaths';
import { context } from '../../../App';

const activityFields = ['billed', 'nextStatement', 'heldFunds', 'heldReceiptCredit'];

const findBusiness = (entities, id) => entities?.find(entity => Number(entity.billing_entity_id) === Number(id));

// The business a profile opens on: the only one with activity for this client, else the account default
// (also when several businesses have activity).
const openingBusinessFor = async (customerID, entities, defaultId) => {
   const { balances } = await entitiesCall(`/balances?customerId=${customerID}`);
   if (!Array.isArray(balances)) throw new Error('Unable to load balances.');
   const active = balances.filter(row => activityFields.some(field => Number(row[field] || 0) !== 0));
   const only = active.length === 1 && findBusiness(entities, active[0].billing_entity_id);
   return only ? Number(only.billing_entity_id) : defaultId;
};

function BusinessPicker({ entities, entityId, onChange }) {
   // Bookmarks and the default rules can select a retired business. Keep that scope visible.
   const options = entities.filter(business => business.active || Number(business.billing_entity_id) === entityId);
   const label = business => business.active ? business.name : `${business.name} (inactive)`;
   if (options.length > 4) return (
      <TextField select size='small' label='Business' SelectProps={{ native: true }} value={entityId}
         onChange={event => onChange(Number(event.target.value))} sx={{ width: 240, maxWidth: '100%' }}>
         {options.map(business => <option key={business.billing_entity_id} value={business.billing_entity_id} disabled={!business.active}>{label(business)}</option>)}
      </TextField>
   );
   return (
      <ToggleButtonGroup exclusive size='small' aria-label='Business' value={entityId}
         onChange={(_, value) => { if (value != null) onChange(value); }}
         sx={{
            p: 0.375, maxWidth: '100%', flexWrap: 'wrap', bgcolor: 'grey.100', border: 1, borderColor: 'divider', borderRadius: 1,
            '& .MuiToggleButtonGroup-grouped': { border: 0, borderRadius: 1, m: 0, px: 1.25, py: 0.5, textTransform: 'none', overflowWrap: 'anywhere' },
            '& .Mui-selected, & .Mui-selected:hover': { color: 'primary.dark', bgcolor: 'background.paper', boxShadow: 1 }
         }}>
         {options.map(business => (
            <ToggleButton key={business.billing_entity_id} value={Number(business.billing_entity_id)} disabled={!business.active}>
               {label(business)}
            </ToggleButton>
         ))}
      </ToggleButtonGroup>
   );
}

export default function CustomerProfileSubRoutes(props) {
   const { customerId, '*': tab } = useParams();
   const { search, hash, state } = useLocation();
   if (!Number(customerId)) return <Navigate replace to='/clients' />;
   if (!tab || /^overview\/*$/i.test(tab)) {
      return <Navigate replace state={state} to={{ pathname: `/clients/${customerId}/statements`, search, hash }} />;
   }
   return <ClientProfileTabs {...props} />;
}

function ClientProfileTabs({ customerData, setCustomerData }) {
   const navigate = useNavigate();
   const location = useLocation();
   const { customerId } = useParams();
   const customerID = customerId ? Number(customerId) : null;
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   // The account's businesses. The default one also owns the records that name no business.
   const [directory, setDirectory] = useState({});
   const [directoryRetry, setDirectoryRetry] = useState(0);
   useEffect(() => {
      let live = true;
      setDirectory({});
      entitiesCall()
         .then(({ entities = [] }) => {
            if (live) setDirectory(entities.length ? { entities } : { error: 'No billing business is set up for this account.' });
         })
         .catch(e => {
            if (live) setDirectory({ error: entityError(e) });
         });
      return () => {
         live = false;
      };
   }, [accountID, directoryRetry]);

   // The URL owns the selection on every tab. One business is always selected: a URL without a known
   // entityId gets the opening business written into it.
   const [searchParams] = useSearchParams();
   const { entities } = directory;
   const requested = searchParams.get('entityId');
   const entityId = validId(requested) && findBusiness(entities, requested) ? Number(requested) : null;
   const defaultBusiness = entities && (entities.find(entity => entity.is_default) || entities.find(entity => entity.active) || entities[0]);
   const defaultId = defaultBusiness ? Number(defaultBusiness.billing_entity_id) : null;
   const setEntityId = value => {
      const next = new URLSearchParams(searchParams);
      next.set('entityId', String(value));
      // Only the search changes: a bookmarked section (the URL fragment) is kept.
      navigate({ pathname: location.pathname, search: `?${next}`, hash: location.hash }, { replace: true, state: location.state });
   };
   // The balances call can finish after a tab change, so it writes through the setter of the latest render.
   const setEntityIdRef = useRef(setEntityId);
   setEntityIdRef.current = setEntityId;

   const choosingDefault = Boolean(customerID && entities && !entityId);
   // Set when the activity lookup failed and the default business was opened instead.
   const [lookupFailure, setLookupFailure] = useState(null);

   useEffect(() => {
      if (!choosingDefault) return;
      let cancelled = false;
      setLookupFailure(null);
      openingBusinessFor(customerID, entities, defaultId)
         .then(business => {
            if (!cancelled) setEntityIdRef.current(business);
         })
         .catch(e => {
            if (cancelled) return;
            setLookupFailure({ customerID, entityId: defaultId, message: entityError(e) });
            setEntityIdRef.current(defaultId);
         });
      return () => {
         cancelled = true;
      };
   }, [choosingDefault, customerID, entities, defaultId]);

   // The loaded profile is kept with the client and business it was loaded for. A profile for another selection
   // is not used: the tabs show Loading until the profile for the current selection arrives, so no tab (Explain
   // in particular) ever starts its reads for the new business and is then remounted when the profile reloads.
   const [callProfileData, setCallProfileData] = useState(new Date());
   const profileKey = `${customerID}:${entityId}:${callProfileData.getTime()}`;
   const [loadedProfile, setLoadedProfile] = useState(null);
   const profileData = entityId && loadedProfile && loadedProfile.key === profileKey ? loadedProfile.data : null;
   // Keep the shared contact available while Edit client loads another business or retries a failed load.
   const isEdit = /\/edit\/*$/i.test(location.pathname);
   const heldContact = useRef(null);
   if (!isEdit || heldContact.current?.customerID !== customerID) heldContact.current = null;
   if (isEdit && !heldContact.current && profileData?.status === 200 && profileData.customerData?.customerData) {
      heldContact.current = { customerID, contact: profileData.customerData.customerData };
   }
   const editContact = heldContact.current?.contact;
   // A client's name and contact are the same in every business, so the card keeps the last loaded ones while
   // another business of that client loads. A reload (callProfileData) starts again without them.
   const lastClient = useRef(null);
   const loadedContact = profileData?.status === 200 ? profileData.customerData?.customerData : null;
   if (loadedContact) lastClient.current = { customerID, loadedAt: callProfileData, contact: loadedContact };
   const switchingContact =
      !profileData && lastClient.current?.customerID === customerID && lastClient.current.loadedAt === callProfileData
         ? lastClient.current.contact
         : null;
   // What the header and the ledger tabs show: the selected business's records only.
   const businessProfile = useMemo(() => scopeProfile(profileData, entityId, entityId === defaultId), [profileData, entityId, defaultId]);

   const basePath = customerID ? `/clients/${customerID}` : '/clients';

   const menuOptions = useMemo(
      () => fetchMenuOptions(navigate, canAccessAccountAudit(loggedInUser), basePath, canAccessAuditRecord(loggedInUser), canExplainAccount(loggedInUser)),
      [navigate, loggedInUser, basePath]
   );

   // Match tabs by pathname while keeping the business and work-through date in their links.
   const navigation = (
      <Box sx={{ borderBottom: 1, borderColor: 'divider', minWidth: 0, px: { sm: 1 } }}>
         <Tabs aria-label='Page sections' value={menuOptions.find(tab => tab.route === location.pathname)?.route || false}
            variant='scrollable' scrollButtons='auto' allowScrollButtonsMobile>
            {menuOptions.map(tab => <Tab key={tab.route} value={tab.route} label={tab.display} component={Link} to={tab.route + location.search} />)}
         </Tabs>
      </Box>
   );

   useEffect(() => {
      // A customerID change (or callProfileData refresh) fires a new request
      // while an older one may still be in flight — without this guard, a
      // slower stale response landing after a faster newer one would
      // overwrite it with the WRONG customer's data (or a stale error).
      let cancelled = false;
      const key = `${customerID}:${entityId}:${callProfileData.getTime()}`;
      setLoadedProfile(null);
      // The profile is loaded for one business, so it waits for the selection.
      if (!entityId) return;
      const apiCall = async () => {
         const fetchCustomerInformation = await fetchCustomerProfileInformation(accountID, userID, customerID, token, entityId);
         if (!cancelled) setLoadedProfile({ key, data: fetchCustomerInformation });
      };
      apiCall();
      return () => {
         cancelled = true;
      };
   }, [customerID, callProfileData, accountID, userID, token, entityId]);

   const profileError = profileData && (profileData.status !== 200 || !profileData.customerData?.customerData);
   const changeBusiness = value => {
      setLookupFailure(null);
      sessionStorage.setItem(`ds2.business.${accountID}.${customerID}`, String(value));
      setEntityId(value);
   };

   return (
      <>
         {lookupFailure?.customerID === customerID && lookupFailure.entityId === entityId && (
            <Alert severity='warning' sx={{ mt: 2 }}>
               Could not check which business has activity for this client, so the default business is shown. {lookupFailure.message}
            </Alert>
         )}
         {directory.error ? (
            <LoadError message={directory.error} onRetry={() => setDirectoryRetry(count => count + 1)} />
         ) : profileError && !editContact ? (
            <LoadError message={profileData.message || 'Client not found.'} onRetry={() => setCallProfileData(new Date())} />
         ) : (
            <CustomerProfile
               profileData={businessProfile}
               heldContact={editContact || switchingContact}
               entityId={entityId}
               isDefaultBusiness={entityId === defaultId}
               businessName={findBusiness(entities, entityId)?.name}
               businessPicker={entities && entityId && <BusinessPicker entities={entities} entityId={entityId} onChange={changeBusiness} />}
               onEdit={() => navigate(basePath + '/edit' + location.search)}
            />
         )}
         <Paper variant='outlined' sx={{ borderRadius: 2, minWidth: 0 }}>
            {navigation}
            {(editContact || (profileData && !profileError)) && (
               <Box sx={{ p: { xs: 1, sm: 2 } }}>
                  <Routes>
                     <Route path='statements' element={<CustomerProfileInvoices profileData={businessProfile} entityId={entityId} />} />
                     <Route path='work' element={<CustomerProfileTransactions profileData={businessProfile} />} />
                     <Route path='jobs' element={<CustomerProfileJobs profileData={businessProfile} setCustomerData={setCustomerData} />} />
                     <Route path='receipts' element={<CustomerProfilePayments entityId={entityId} defaultEntityId={defaultId} profileData={businessProfile} />} />
                     <Route path='credits' element={<CustomerRetainers entityId={entityId} profileData={businessProfile} onChanged={() => setCallProfileData(new Date())} />} />
                     {/* CustomerProfileExplain gates itself with canExplainAccount (Manager, Admin, Super Admin) before any request. */}
                     <Route path='explain' element={<CustomerProfileExplain profileData={businessProfile} entityId={entityId} />} />
                     <Route
                        path='aiAudit'
                        element={
                           <AuditorProtectedAccessRoute hint={accountAuditRunHint}>
                              <CustomerProfileAIAudit profileData={profileData} entityId={entityId} isDefaultBusiness={entityId === defaultId} />
                           </AuditorProtectedAccessRoute>
                        }
                     />
                     <Route
                        path='edit'
                        element={
                           <EditCustomerProfile
                              key={customerID}
                              initialContact={editContact}
                              profileData={profileData}
                              entityId={entityId}
                              customerData={customerData}
                              setCustomerData={setCustomerData}
                              setCallProfileData={setCallProfileData}
                           />
                        }
                     />
                     <Route path='auditRecord' element={<AuditRecordProtectedAccess><CustomerProfileAuditRecord profileData={businessProfile} /></AuditRecordProtectedAccess>} />
                  </Routes>
               </Box>
            )}
         </Paper>
      </>
   );
}

// showExplain: Manager, Admin and Super Admin only, canExplainAccount(user).
export const fetchMenuOptions = (navigate, showAudit, basePath, showAuditRecord = false, showExplain = false) => [
   {
      display: 'Statements',
      value: 'statements',
      route: `${basePath}/statements`,
      onClick: () => navigate(`${basePath}/statements`)
   },
   {
      display: 'Work',
      value: 'work',
      route: `${basePath}/work`,
      onClick: () => navigate(`${basePath}/work`)
   },
   {
      display: 'Jobs',
      value: 'jobs',
      route: `${basePath}/jobs`,
      onClick: () => navigate(`${basePath}/jobs`)
   },
   {
      display: 'Receipts',
      value: 'receipts',
      route: `${basePath}/receipts`,
      onClick: () => navigate(`${basePath}/receipts`)
   },
   {
      display: 'Credits & retainers',
      value: 'credits',
      route: `${basePath}/credits`,
      onClick: () => navigate(`${basePath}/credits`)
   },
   ...(showExplain ? [{display:'Explain this account',value:'explain',route:`${basePath}/explain`,onClick:()=>navigate(`${basePath}/explain`)}] : []),
   ...(showAudit
      ? [
           {
              display: 'AI Audit',
              value: 'aiAudit',
              route: `${basePath}/aiAudit`,
              onClick: () => navigate(`${basePath}/aiAudit`)
           }
        ]
      : []),
   ...(showAuditRecord ? [{display:'Audit record',value:'auditRecord',route:`${basePath}/auditRecord`,onClick:()=>navigate(`${basePath}/auditRecord`)}] : []),
   {
      display: 'Edit client',
      value: 'edit',
      route: `${basePath}/edit`,
      onClick: () => navigate(`${basePath}/edit`)
   }
];
