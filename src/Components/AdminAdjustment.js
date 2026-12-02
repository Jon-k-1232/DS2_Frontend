import React,{useContext} from 'react';
import {context} from '../App';
import AccessDeniedNotice from './Design/AccessDeniedNotice';
export const isAdjustmentAdmin=role=>['admin','super admin'].includes(String(role || '').toLowerCase());
export default function AdminAdjustment({children}){const {loggedInUser}=useContext(context);return isAdjustmentAdmin(loggedInUser.accessLevel)?children:<AccessDeniedNotice accessLevel={loggedInUser.accessLevel}>Only admins and super admins can apply, edit or remove write-offs and adjustments.</AccessDeniedNotice>;}
