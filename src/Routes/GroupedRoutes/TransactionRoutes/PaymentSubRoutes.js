import LoadError from '../../../Components/LoadError';
import ReceiptApplicationNotice from '../../../Components/ReceiptApplicationNotice';
import React, { useEffect, useState, useContext } from 'react';
import { useLocation, useNavigate, Routes, Route } from 'react-router-dom';
import PageNavigationHeader from '../../../Components/PageNavigationHeader/PageNavigationHeader';
import { fetchSinglePayment, fetchCustomerProfileInformation } from '../../../Services/ApiCalls/FetchCalls';
import { context } from '../../../App';
import DeletePayment from '../../../Pages/Transactions/TransactionForms/DeleteTransaction/DeletePayment';
import ReversePayment from '../../../Pages/Transactions/TransactionForms/ReversePayment/ReversePayment';
import ErrorBoundary from '../../../Components/ErrorBoundary';

export default function PaymentSubRoutes({ customerData, setCustomerData }) {
   const navigate = useNavigate();
   const location = useLocation();
   const { accountID, userID, token, accessLevel } = useContext(context).loggedInUser;
   const { rowData } = location?.state ?? {};
   const { customer_id, payment_id } = rowData ?? {};
   const menuOptions = fetchMenuOptions(navigate).filter(m=>m.value!=='reversePayment' || ['admin','super admin'].includes((accessLevel || '').toLowerCase()));

   const [paymentData, setPaymentData] = useState(null);
   const [customerProfileData, setCustomerProfileData] = useState([]);

   const [loadError, setLoadError] = useState(null);

   const [attempt, setAttempt] = useState(0);

   useEffect(() => {
      if (payment_id == null) return;
      let active = true;
      const fetchPaymentData = async () => {
         setLoadError(null);
         setPaymentData(null);
         try {
            const fetchPayment = await fetchSinglePayment(payment_id, accountID, userID, token);
            if (!active) return;
            const record = fetchPayment?.activePaymentData?.activePayments?.[0];
            if (fetchPayment?.status >= 400 || !record) {
               setLoadError(fetchPayment?.message || 'Unable to load payment.');
               return;
            }
            if (customer_id == null) {
               setCustomerProfileData([]);
               setPaymentData(record);
               return;
            }
            const customerInfo = await fetchCustomerProfileInformation(accountID, userID, customer_id, token);
            if (!active) return;
            if (customerInfo?.status >= 400) {
               setLoadError(customerInfo.message || 'Unable to load client.');
               return;
            }
            setPaymentData(record);
            setCustomerProfileData({ ...customerInfo });
         } catch {
            if (active) setLoadError('Unable to load payment.');
         }
      };
      fetchPaymentData();
      return () => { active = false; };
   }, [payment_id, customer_id, accountID, userID, token, attempt]);

   return (
      <>
         <PageNavigationHeader menuOptions={menuOptions} onClickNavigation={() => {}} navigationState={location.state} />

         {loadError ? (
            <LoadError message={loadError} onRetry={() => setAttempt(value => value + 1)} />
         ) : payment_id != null && !paymentData ? (
            <p role="status">Loading payment…</p>
         ) : (
            <>
               {paymentData?.receipt_id && <ReceiptApplicationNotice receiptId={paymentData.receipt_id}/>}
               <Routes>
                  <Route
                     path='deletePayment'
                     element={
                        <ErrorBoundary fallbackComponent='/transactions/customerPayments'>
                           <DeletePayment customerData={customerData} setCustomerData={data => setCustomerData(data)} paymentData={paymentData ?? {}} customerProfileData={customerProfileData} />
                        </ErrorBoundary>
                     }
                  />
                  <Route
                     path='reversePayment'
                     element={
                        <ErrorBoundary fallbackComponent='/transactions/customerPayments'>
                           <ReversePayment customerData={customerData} setCustomerData={data => setCustomerData(data)} paymentData={paymentData ?? {}} />
                        </ErrorBoundary>
                     }
                  />
                  {/*
                  Edit is not implemented yet

                  <Route
                path='editPayment'
                element={
                  <ErrorBoundary fallbackComponent='/transactions/customerPayments'>
                    <EditPayment
                      customerData={customerData}
                      setCustomerData={data => setCustomerData(data)}
                      paymentData={paymentData ?? {}}
                      customerProfileData={customerProfileData}
                    />
                  </ErrorBoundary>
                }
              /> */}
               </Routes>
            </>
         )}
      </>
   );
}

const fetchMenuOptions = navigate => [
   {
      display: 'Delete payment',
      value: 'deletePayment',
      route: '/transactions/customerPayments/deletePayment',
      onClick: () => navigate('/transactions/customerPayments/deletePayment')
   },
   {
      display: 'Reverse payment (NSF)',
      value: 'reversePayment',
      route: '/transactions/customerPayments/reversePayment',
      onClick: () => navigate('/transactions/customerPayments/reversePayment')
   }
   // {
   //   display: 'Edit Payment',
   //   value: 'editPayment',
   //   route: '/transactions/customerPayments/editPayment',
   //   onClick: () => navigate('/transactions/customerPayments/editPayment')
   // }
];
