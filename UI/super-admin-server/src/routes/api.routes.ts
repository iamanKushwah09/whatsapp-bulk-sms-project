import { Router } from 'express';
import { login, changePassword, sendPasswordResetOtp, verifyOtpAndReset } from '../controllers/auth.controller';
import {
  createLicense,
  updateLicense,
  deleteLicense,
  listLicenses,
  revokeLicense,
  reactivateLicense,
  verifyLicense,
  getLicenseQuotaHistory
} from '../controllers/license.controller';
import { getModes, updateModeStatus } from '../controllers/mode.controller';
import { requireSuperAdmin } from '../middleware/auth.middleware';

const router = Router();

// Public Super Admin Auth
router.post('/super-admin/login', login);

// Public Password Reset (OTP via Email)
router.post('/super-admin/forgot-password/send-otp', sendPasswordResetOtp);
router.post('/super-admin/forgot-password/verify-otp', verifyOtpAndReset);

// Protected: Change Password (requires current password)
router.post('/super-admin/change-password', requireSuperAdmin, changePassword);

// Public Phone-Home Endpoint (called by vendor-backends)
router.post('/api/verify-license', verifyLicense);

// Protected Super Admin License Management Endpoints
router.post('/super-admin/admins', requireSuperAdmin, createLicense);
router.get('/super-admin/admins', requireSuperAdmin, listLicenses);
router.get('/super-admin/admins/history/all', requireSuperAdmin, getLicenseQuotaHistory);
router.get('/super-admin/admins/:license_id/history', requireSuperAdmin, getLicenseQuotaHistory);
router.put('/super-admin/admins/:license_id', requireSuperAdmin, updateLicense);
router.patch('/super-admin/admins/:license_id', requireSuperAdmin, updateLicense);
router.delete('/super-admin/admins/:license_id', requireSuperAdmin, deleteLicense);
router.patch('/super-admin/admins/:license_id/revoke', requireSuperAdmin, revokeLicense);
router.patch('/super-admin/admins/:license_id/reactivate', requireSuperAdmin, reactivateLicense);

// Protected Super Admin Mode Management Endpoints (Global Kill-Switch)
router.get('/super-admin/modes', requireSuperAdmin, getModes);
router.patch('/super-admin/modes/:mode_key', requireSuperAdmin, updateModeStatus);

export default router;

