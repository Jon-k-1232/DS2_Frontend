import { entitiesCall, entityError } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import React, { startTransition, useEffect, useState, useContext, useMemo, useRef } from 'react';
import { Alert, Box, Paper, Tab, Tabs } from '@mui/material';
import { useLocation, useNavigate, useParams, useSearchParams, Routes, Route, Link, Navigate } from 'react-router-dom';
import LoadError from '../../../Components/LoadError';
import { BusinessChoice } from '../../../Components/Design/BusinessScopePicker';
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
import AuditorProtectedAccessRoute, { canAccessAccountAudit } from '../../AuditorProtectedAccess';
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
   const locationForEntity = value => {
      const next = new URLSearchParams(searchParams);
      next.set('entityId', String(value));
      // Only the search changes: a bookmarked section (the URL fragment) is kept.
      return { pathname: location.pathname, search: `?${next}`, hash: location.hash };
   };
   // Resolve the business alongside any pending tab transition. The committed tab supplies the URL.
   const [opening, setOpening] = useState(null);

   const choosingDefault = Boolean(customerID && entities && !entityId);
   // Set when the activity lookup failed and the default business was opened instead.
   const [lookupFailure, setLookupFailure] = useState(null);

   useEffect(() => {
      if (!choosingDefault) {
         setOpening(null);
         return;
      }
      let cancelled = false;
      setLookupFailure(null);
      openingBusinessFor(customerID, entities, defaultId)
         .then(business => {
            if (!cancelled) startTransition(() => setOpening({ customerID, entities, business }));
         })
         .catch(e => {
            if (cancelled) return;
            // A client that does not exist (404) gets the profile's own "Client not found." only; a second
            // "could not check which business" alert repeating it would add nothing.
            if (e?.response?.status !== 404) setLookupFailure({ customerID, entityId: defaultId, message: entityError(e) });
            startTransition(() => setOpening({ customerID, entities, business: defaultId }));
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
   // The Explain tab's latest result, offered to the summary for the figures it already knows.
   const [explained, setExplained] = useState(null);
   // Unconfirmed events stay with this client when the business changes. Selection
   // and success messages stay with the business visit in which the save began.
   const retainerProfile = useMemo(() => ({ client: `${accountID}:${customerID}`, unresolved: {} }), [accountID, customerID]);
   const profileScope = `${retainerProfile.client}:${entityId}`;
   const scopeRef = useRef(profileScope);
   scopeRef.current = profileScope;
   const retainerMemory = useMemo(() => ({
      scope: profileScope, current: { unresolved: retainerProfile.unresolved }
   }), [profileScope, retainerProfile]);
   // A saved retainer event reloads the profile, unless the page has moved to another client or business since.
   // The reload is soft: the profile already on screen stays until the new one arrives, so the tab is not remounted.
   const [softReload, setSoftReload] = useState(0);
   const reloadRetainers = () => {
      if (scopeRef.current !== profileScope) return;
      const next = new Date();
      setSoftReload(next.getTime());
      setCallProfileData(next);
   };
   const profileBase = `${customerID}:${entityId}`;
   const profileData = entityId && loadedProfile && (loadedProfile.key === profileKey
      || (loadedProfile.base === profileBase && softReload === callProfileData.getTime())) ? loadedProfile.data : null;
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
      if (softReload !== callProfileData.getTime()) setLoadedProfile(null);
      // A reload or another client or business starts without the figure the Explain tab last published.
      setExplained(null);
      // The profile is loaded for one business, so it waits for the selection.
      if (!entityId) return;
      const apiCall = async () => {
         const fetchCustomerInformation = await fetchCustomerProfileInformation(accountID, userID, customerID, token, entityId);
         if (!cancelled) setLoadedProfile({ key, base: `${customerID}:${entityId}`, data: fetchCustomerInformation });
      };
      apiCall();
      return () => {
         cancelled = true;
      };
      // softReload only changes together with callProfileData.
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [customerID, callProfileData, accountID, userID, token, entityId]);

   const profileError = profileData && (profileData.status !== 200 || !profileData.customerData?.customerData);
   const changeBusiness = value => {
      setLookupFailure(null);
      sessionStorage.setItem(`ds2.business.${accountID}.${customerID}`, String(value));
      navigate(locationForEntity(value), { replace: true, state: location.state });
   };

   return (
      <>
         {choosingDefault && opening?.customerID === customerID && opening.entities === entities && (
            <Navigate replace state={location.state} to={locationForEntity(opening.business)} />
         )}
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
               explained={explained}
               heldContact={editContact || switchingContact}
               entityId={entityId}
               isDefaultBusiness={entityId === defaultId}
               businessName={findBusiness(entities, entityId)?.name}
               businessPicker={entities && entityId && <BusinessChoice entities={entities} value={entityId} onChange={changeBusiness} />}
               onEdit={() => navigate(basePath + '/edit' + location.search)}
            />
         )}
         <Paper variant='outlined' sx={{ borderRadius: 2, minWidth: 0 }}>
            {navigation}
            {(editContact || (profileData && !profileError)) && (
               <Box sx={{ p: { xs: 1, sm: 2 } }}>
                  <Routes>
                     <Route path='statements' element={<CustomerProfileInvoices profileData={businessProfile} entityId={entityId} />} />
                     <Route path='work' element={<CustomerProfileTransactions onRetry={() => setCallProfileData(new Date())} profileData={businessProfile} />} />
                     <Route path='jobs' element={<CustomerProfileJobs profileData={businessProfile} setCustomerData={setCustomerData} />} />
                     <Route path='receipts' element={<CustomerProfilePayments onRetry={() => setCallProfileData(new Date())} entityId={entityId} defaultEntityId={defaultId} profileData={businessProfile} />} />
                     <Route path='credits' element={<CustomerRetainers entityId={entityId} eventsMemory={retainerMemory} profileData={businessProfile} onChanged={reloadRetainers} />} />
                     {/* CustomerProfileExplain gates itself with canExplainAccount (Manager, Admin, Super Admin) before any request. */}
                     <Route path='explain' element={<CustomerProfileExplain profileData={businessProfile} entityId={entityId} onExplained={setExplained} />} />
                     <Route
                        path='aiAudit'
                        element={
                           <AuditorProtectedAccessRoute>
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
              display: 'AI audit',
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
