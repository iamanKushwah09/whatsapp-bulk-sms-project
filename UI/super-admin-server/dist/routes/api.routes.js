"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const auth_controller_1 = require("../controllers/auth.controller");
const license_controller_1 = require("../controllers/license.controller");
const mode_controller_1 = require("../controllers/mode.controller");
const auth_middleware_1 = require("../middleware/auth.middleware");
const router = (0, express_1.Router)();
// Public Super Admin Auth
router.post('/super-admin/login', auth_controller_1.login);
// Public Password Reset (OTP via Email)
router.post('/super-admin/forgot-password/send-otp', auth_controller_1.sendPasswordResetOtp);
router.post('/super-admin/forgot-password/verify-otp', auth_controller_1.verifyOtpAndReset);
// Protected: Change Password (requires current password)
router.post('/super-admin/change-password', auth_middleware_1.requireSuperAdmin, auth_controller_1.changePassword);
// Public Phone-Home Endpoint (called by vendor-backends)
router.post('/api/verify-license', license_controller_1.verifyLicense);
// Protected Super Admin License Management Endpoints
router.post('/super-admin/admins', auth_middleware_1.requireSuperAdmin, license_controller_1.createLicense);
router.get('/super-admin/admins', auth_middleware_1.requireSuperAdmin, license_controller_1.listLicenses);
router.get('/super-admin/admins/history/all', auth_middleware_1.requireSuperAdmin, license_controller_1.getLicenseQuotaHistory);
router.get('/super-admin/admins/:license_id/history', auth_middleware_1.requireSuperAdmin, license_controller_1.getLicenseQuotaHistory);
router.put('/super-admin/admins/:license_id', auth_middleware_1.requireSuperAdmin, license_controller_1.updateLicense);
router.patch('/super-admin/admins/:license_id', auth_middleware_1.requireSuperAdmin, license_controller_1.updateLicense);
router.delete('/super-admin/admins/:license_id', auth_middleware_1.requireSuperAdmin, license_controller_1.deleteLicense);
router.patch('/super-admin/admins/:license_id/revoke', auth_middleware_1.requireSuperAdmin, license_controller_1.revokeLicense);
router.patch('/super-admin/admins/:license_id/reactivate', auth_middleware_1.requireSuperAdmin, license_controller_1.reactivateLicense);
// Protected Super Admin Mode Management Endpoints (Global Kill-Switch)
router.get('/super-admin/modes', auth_middleware_1.requireSuperAdmin, mode_controller_1.getModes);
router.patch('/super-admin/modes/:mode_key', auth_middleware_1.requireSuperAdmin, mode_controller_1.updateModeStatus);
exports.default = router;
