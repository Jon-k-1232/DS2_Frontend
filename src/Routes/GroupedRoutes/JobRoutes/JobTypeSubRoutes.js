import LoadError from '../../../Components/LoadError';
import React, { useEffect, useState, useContext } from 'react';
import { useLocation, useNavigate, Routes, Route } from 'react-router-dom';
import PageNavigationHeader from '../../../Components/PageNavigationHeader/PageNavigationHeader';
import { fetchSingleJobType } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import DeleteJobTypes from '../../../Pages/Jobs/JobForms/DeleteJob/DeleteJobTypes';
import EditJobTypes from '../../../Pages/Jobs/JobForms/EditJob/EditJobTypes';
import ErrorBoundary from '../../../Components/ErrorBoundary';

export default function JobTypeSubRoutes({ customerData, setCustomerData }) {
   const navigate = useNavigate();
   const location = useLocation();
   const { accountID, userID, token } = useContext(context).loggedInUser;
   const { rowData } = location?.state ?? {};
   const { job_type_id } = rowData ?? {};
   const menuOptions = fetchMenuOptions(navigate);

   const [jobTypeData, setJobTypeData] = useState(null);

   const [loadError, setLoadError] = useState(null);

   const [attempt, setAttempt] = useState(0);

   useEffect(() => {
      if (job_type_id == null) return;
      let active = true;
      const fetchJobData = async () => {
         setLoadError(null);
         setJobTypeData(null);
         try {
            const data = await fetchSingleJobType(job_type_id, accountID, userID, token);
            if (!active) return;
            const record = data?.activeJobData?.activeJobs?.[0];
            if (data?.status >= 400 || !record) {
               setLoadError(data?.message || 'Unable to load job type.');
               return;
            }
            setJobTypeData(record);
         } catch {
            if (active) setLoadError('Unable to load job type.');
         }
      };
      fetchJobData();
      return () => { active = false; };
   }, [job_type_id, accountID, userID, token, attempt]);

   return (
      <>
         <PageNavigationHeader menuOptions={menuOptions} onClickNavigation={() => {}} navigationState={location.state} />

         {loadError ? (
            <LoadError message={loadError} onRetry={() => setAttempt(value => value + 1)} />
         ) : job_type_id != null && !jobTypeData ? (
            <p role="status">Loading job type…</p>
         ) : (
            <Routes>
               <Route
                  path='deleteJobType'
                  element={
                     <ErrorBoundary fallbackComponent='/jobs/jobTypesList'>
                        <DeleteJobTypes customerData={customerData} setCustomerData={data => setCustomerData(data)} jobTypeData={jobTypeData ?? {}} />
                     </ErrorBoundary>
                  }
               />
               <Route
                  path='editJobType'
                  element={
                     <ErrorBoundary fallbackComponent='/jobs/jobTypesList'>
                        <EditJobTypes customerData={customerData} setCustomerData={data => setCustomerData(data)} jobTypeData={jobTypeData ?? {}} />
                     </ErrorBoundary>
                  }
               />
            </Routes>
         )}
      </>
   );
}

const fetchMenuOptions = navigate => [
   {
      display: 'Delete job type',
      value: 'deleteJobType',
      route: '/jobs/jobTypesList/deleteJobType',
      onClick: () => navigate('/jobs/jobTypesList/deleteJobType')
   },
   {
      display: 'Edit job type',
      value: 'editJobType',
      route: '/jobs/jobTypesList/editJobType',
      onClick: () => navigate('/jobs/jobTypesList/editJobType')
   }
];
