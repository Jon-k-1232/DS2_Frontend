import LoadError from '../../../Components/LoadError';
import { useEffect, useState, useContext } from 'react';
import { useLocation, useNavigate, Routes, Route } from 'react-router-dom';
import PageNavigationHeader from '../../../Components/PageNavigationHeader/PageNavigationHeader';
import { fetchSingleJobCategory } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import DeleteJobCategory from '../../../Pages/Jobs/JobForms/DeleteJob/DeleteJobCategory';
import EditJobCategory from '../../../Pages/Jobs/JobForms/EditJob/EditJobCategory';
import ErrorBoundary from '../../../Components/ErrorBoundary';

export default function JobCategorySubRoutes({ customerData, setCustomerData }) {
   const navigate = useNavigate();
   const location = useLocation();
   const { accountID, userID, token } = useContext(context).loggedInUser;
   const { rowData } = location?.state ?? {};
   const { customer_job_category_id } = rowData ?? {};
   const menuOptions = fetchMenuOptions(navigate);

   const [jobCategoryData, setJobCategoryData] = useState(null);

   const [loadError, setLoadError] = useState(null);

   const [attempt, setAttempt] = useState(0);

   useEffect(() => {
      if (customer_job_category_id == null) return;
      let active = true;
      const fetchJobData = async () => {
         setLoadError(null);
         setJobCategoryData(null);
         try {
            const data = await fetchSingleJobCategory(customer_job_category_id, accountID, userID, token);
            if (!active) return;
            const record = data?.activeJobCategoriesData?.activeJobCategory?.[0];
            if (data?.status >= 400 || !record) {
               setLoadError(data?.message || 'Unable to load job category.');
               return;
            }
            setJobCategoryData(record);
         } catch {
            if (active) setLoadError('Unable to load job category.');
         }
      };
      fetchJobData();
      return () => { active = false; };
   }, [customer_job_category_id, accountID, userID, token, attempt]);

   return (
      <>
         <PageNavigationHeader menuOptions={menuOptions} onClickNavigation={() => {}} navigationState={location.state} />

         {loadError ? (
            <LoadError message={loadError} onRetry={() => setAttempt(value => value + 1)} />
         ) : customer_job_category_id != null && !jobCategoryData ? (
            <p role="status">Loading job category…</p>
         ) : (
            <Routes>
               <Route
                  path='deleteJobCategory'
                  element={
                     <ErrorBoundary fallbackComponent='/jobs/jobCategoriesList'>
                        <DeleteJobCategory customerData={customerData} setCustomerData={data => setCustomerData(data)} jobCategoryData={jobCategoryData ?? {}} />
                     </ErrorBoundary>
                  }
               />
               <Route
                  path='editJobCategory'
                  element={
                     <ErrorBoundary fallbackComponent='/jobs/jobCategoriesList'>
                        <EditJobCategory customerData={customerData} setCustomerData={data => setCustomerData(data)} jobCategoryData={jobCategoryData ?? {}} />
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
      display: 'Delete job category',
      value: 'deleteJobCategory',
      route: '/jobs/jobCategoriesList/deleteJobCategory',
      onClick: () => navigate('/jobs/jobCategoriesList/deleteJobCategory')
   },
   {
      display: 'Edit job category',
      value: 'editJobCategory',
      route: '/jobs/jobCategoriesList/editJobCategory',
      onClick: () => navigate('/jobs/jobCategoriesList/editJobCategory')
   }
];
