import EntityPicker from '../../../Components/BillingEntities/EntityPicker';
import { entitiesCall } from '../../../Services/ApiCalls/BillingEntitiesCalls';
import React, { useEffect, useState, useContext, useMemo, useRef } from 'react';
import { Box, Button, Tab, Tabs } from '@mui/material';
import { useLocation, useNavigate, useParams, useSearchParams, Routes, Route, Link } from 'react-router-dom';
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
import { canExplainAccount } from '../../../Pages/Customer/CustomerProfile/explainText';
import AuditRecordProtectedAccess, { canAccessAuditRecord } from '../../AuditRecordProtectedAccess';
import AuditorProtectedAccessRoute, { accountAuditRunHint, canAccessAccountAudit } from '../../AuditorProtectedAccess';
import { validId } from '../../routePaths';
import { context } from '../../../App';

const activityFields = ['billed', 'nextStatement', 'heldFunds', 'heldReceiptCredit'];

// The business a profile opens on: the only one with activity, or the account default when none has any.
// A null business keeps All businesses (two or more with activity, or a response without balance rows).
// A response with balance rows is returned too, so All businesses can show it without a second read.
const defaultBusinessFor = async customerID => {
   const response = await entitiesCall(`/balances?customerId=${customerID}`);
   const { balances } = response;
   if (!Array.isArray(balances)) return { business: null };
   const active = balances.filter(row => activityFields.some(field => Number(row[field] || 0) !== 0));
   if (active.length) return { business: active.length === 1 ? active[0].billing_entity_id : null, response };
   const { entities = [] } = await entitiesCall();
   return { business: entities.find(entity => entity.is_default)?.billing_entity_id ?? null, response };
};

// CustomerProfileSubRoutes — customer_id lives in the URL (`/clients/:customerId/...`).
// This means Back/Forward navigation works "for free": the URL is the source of truth,
// not location.state, sessionStorage, or context. Reloading or sharing a profile URL
// also works without any extra plumbing.
export default function CustomerProfileSubRoutes({ customerData, setCustomerData }) {
   const navigate = useNavigate();
   const location = useLocation();
   const { customerId } = useParams();
   const customerID = customerId ? Number(customerId) : null;
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;

   // The URL owns the selection on every tab, including All businesses (no entityId).
   const [searchParams, setSearchParams] = useSearchParams();
   const entityId = validId(searchParams.get('entityId')) ? Number(searchParams.get('entityId')) : null;
   const setEntityId = value => {
      const next = new URLSearchParams(searchParams);
      if (value) next.set('entityId', String(value));
      else next.delete('entityId');
      setSearchParams(next, { replace: true });
   };
   // The balances call can finish after a tab change, so it writes through the setter of the latest render.
   const setEntityIdRef = useRef(setEntityId);
   setEntityIdRef.current = setEntityId;

   // A default business is chosen at most once per visit to a client. A URL that already has an entityId, even an
   // invalid one, settles the visit, so it is kept and a later All businesses (picker or Back) is left alone.
   // Another client starts a new visit.
   const hasEntityParam = searchParams.has('entityId');
   const [visit, setVisit] = useState({ customerId, defaulted: hasEntityParam });
   if (visit.customerId !== customerId || (hasEntityParam && !visit.defaulted)) setVisit({ customerId, defaulted: hasEntityParam });
   const choosingDefault = Boolean(customerID) && !hasEntityParam && !visit.defaulted;
   // The lookup's balances, kept only for the first All businesses table of the visit.
   const [openingBalances, setOpeningBalances] = useState(null);

   useEffect(() => {
      if (!choosingDefault) return;
      let cancelled = false;
      const choose = async () => {
         // A failed lookup stays on All businesses, where the profile reports the balance error.
         const { business, response } = await defaultBusinessFor(customerID).catch(() => ({ business: null }));
         if (cancelled) return;
         if (validId(business)) setEntityIdRef.current(business);
         else {
            setOpeningBalances(response ? { customerID, response } : null);
            setVisit({ customerId, defaulted: true });
         }
      };
      choose();
      return () => {
         cancelled = true;
      };
   }, [choosingDefault, customerID, customerId, accountID]);

   // The loaded profile is kept with the client and business it was loaded for. A profile for another selection
   // is not used: the tabs show Loading until the profile for the current selection arrives, so no tab (Explain
   // in particular) ever starts its reads for the new business and is then remounted when the profile reloads.
   const profileKey = `${customerID}:${entityId ?? 'all'}`;
   const [loadedProfile, setLoadedProfile] = useState(null);
   const profileData = !choosingDefault && loadedProfile && loadedProfile.key === profileKey ? loadedProfile.data : null;
   const setProfileData = data => setLoadedProfile({ key: profileKey, data });
   const [callProfileData, setCallProfileData] = useState(new Date());

   // Once any profile has loaded, every later table reads fresh balances: a manual selection, a reload, or a
   // return from the Edit tab. The profile's own effects run before this one, so its first table still gets them.
   useEffect(() => {
      if (profileData) setOpeningBalances(null);
   }, [profileData]);

   const basePath = customerID ? `/clients/${customerID}` : '/clients';

   const menuOptions = useMemo(
      () => fetchMenuOptions(navigate, canAccessAccountAudit(loggedInUser), basePath, canAccessAuditRecord(loggedInUser), canExplainAccount(loggedInUser)),
      [navigate, loggedInUser, basePath]
   );

   // Match tabs by pathname while keeping the business and work-through date in their links.
   const navigation = (
      <Box sx={{ borderBottom: 1, borderColor: 'divider', minWidth: 0 }}>
         <Tabs aria-label='Page sections' value={menuOptions.find(tab => tab.route === location.pathname)?.route || false}
            variant='scrollable' scrollButtons='auto' allowScrollButtonsMobile>
            {menuOptions.map(tab => <Tab key={tab.route} value={tab.route} label={tab.display} component={Link} to={tab.route + location.search} />)}
         </Tabs>
      </Box>
   );

   useEffect(() => {
      if (!customerID || Number.isNaN(customerID)) {
         navigate('/clients');
         return;
      }
      // A customerID change (or callProfileData refresh) fires a new request
      // while an older one may still be in flight — without this guard, a
      // slower stale response landing after a faster newer one would
      // overwrite it with the WRONG customer's data (or a stale error).
      let cancelled = false;
      const key = `${customerID}:${entityId ?? 'all'}`;
      setLoadedProfile(null);
      // Wait for the default business, so the profile is not loaded for All businesses and then loaded again.
      if (choosingDefault) return;
      const apiCall = async () => {
         const fetchCustomerInformation = await fetchCustomerProfileInformation(accountID, userID, customerID, token, entityId);
         if (!cancelled) setLoadedProfile({ key, data: fetchCustomerInformation });
      };
      apiCall();
      return () => {
         cancelled = true;
      };
   }, [customerID, callProfileData, accountID, userID, token, navigate, entityId, choosingDefault]);

   if (!profileData) {
      return (
         <>
            {navigation}
            <div role='status'>Loading...</div>
         </>
      );
   }

   // Successful load contract: status 200 AND the real contact record
   // (customerByID's actual shape, customerData.customerData). Anything else —
   // a real HTTP 404, a body-shaped {status:404,...} error, a 500 — is not a
   // customer to render tabs/an edit form for.
   if (profileData.status !== 200 || !profileData.customerData?.customerData) {
      return (
         <>
            {navigation}
            <LoadError message={profileData.message || 'Client not found.'} onRetry={() => setCallProfileData(new Date())} />
         </>
      );
   }

   return (
      <>
         {navigation}

         {/* Top spacing keeps the picker's floating label clear of the tab underline. */}
         <Box sx={{ mt: 2 }}>
            <EntityPicker all value={entityId} onChange={setEntityId} customerId={customerID} />
         </Box>
         <Button component={Link} to={`/payments/receive?customerId=${customerID}${entityId?'&entityId='+entityId:''}`}>Receive payment for this client</Button>
         {!location.pathname.endsWith('/edit') && <CustomerProfile profileData={profileData} entityId={entityId}
            initialBalances={openingBalances?.customerID === customerID ? openingBalances.response : undefined} />}

         <Routes>
            <Route path='statements' element={<CustomerProfileInvoices profileData={profileData} />} />
            <Route path='work' element={<CustomerProfileTransactions profileData={profileData} />} />
            <Route path='jobs' element={<CustomerProfileJobs profileData={profileData} setCustomerData={setCustomerData} />} />
            <Route path='receipts' element={<CustomerProfilePayments entityId={entityId} profileData={profileData} />} />
            <Route path='credits' element={<CustomerRetainers entityId={entityId} profileData={profileData} onChanged={() => setCallProfileData(new Date())} />} />
            {/* CustomerProfileExplain gates itself with canExplainAccount (Manager, Admin, Super Admin) before any request. */}
            <Route path='explain' element={<CustomerProfileExplain profileData={profileData} entityId={entityId} />} />
            <Route
               path='aiAudit'
               element={
                  <AuditorProtectedAccessRoute hint={accountAuditRunHint}>
                     <CustomerProfileAIAudit profileData={profileData} />
                  </AuditorProtectedAccessRoute>
               }
            />
            <Route
               path='edit'
               element={
                  <EditCustomerProfile
                     profileData={profileData}
                     setProfileData={data => setProfileData({ ...profileData, data })}
                     customerData={customerData}
                     setCustomerData={data => setCustomerData(data)}
                     setCallProfileData={data => setCallProfileData(data)}
                  />
               }
            />
            <Route path='auditRecord' element={<AuditRecordProtectedAccess><CustomerProfileAuditRecord profileData={profileData} entityId={entityId} /></AuditRecordProtectedAccess>} />
         </Routes>
      </>
   );
}

// showExplain: Manager, Admin and Super Admin only, canExplainAccount(user).
export const fetchMenuOptions = (navigate, showAudit, basePath, showAuditRecord = false, showExplain = false) => [
   {display:'Overview',value:'overview',route:basePath},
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
   ...(showAuditRecord ? [{display:'Audit Record',value:'auditRecord',route:`${basePath}/auditRecord`,onClick:()=>navigate(`${basePath}/auditRecord`)}] : []),
   {
      display: 'Edit client',
      value: 'edit',
      route: `${basePath}/edit`,
      onClick: () => navigate(`${basePath}/edit`)
   }
];
