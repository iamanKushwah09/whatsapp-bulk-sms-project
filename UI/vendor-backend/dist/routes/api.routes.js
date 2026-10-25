"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const activation_controller_1 = require("../controllers/activation.controller");
const admin_controller_1 = require("../controllers/admin.controller");
const auth_controller_1 = require("../controllers/auth.controller");
const contact_controller_1 = require("../controllers/contact.controller");
const user_controller_1 = require("../controllers/user.controller");
const rbac_middleware_1 = require("../middleware/rbac.middleware");
const router = (0, express_1.Router)();
// Public Activation & Status Endpoints
router.get('/admin/status', activation_controller_1.getActivationStatus);
router.post('/admin/status/sync', activation_controller_1.syncLicenseStatus);
router.post('/admin/activate', activation_controller_1.activateVendorSystem);
// Password Management & Email OTP Endpoints
router.post('/auth/change-password', rbac_middleware_1.requireAnyAuth, auth_controller_1.changePassword);
router.post('/auth/forgot-password/send-otp', auth_controller_1.sendPasswordResetOtp);
router.post('/auth/forgot-password/verify-otp', auth_controller_1.verifyOtpAndReset);
// Reseller Admin Auth & Management Endpoints
router.post('/admin/login', admin_controller_1.adminLogin);
router.post('/admin/users', rbac_middleware_1.requireAdmin, admin_controller_1.createUser);
router.get('/admin/users', rbac_middleware_1.requireAdmin, admin_controller_1.listUsers);
router.patch('/admin/users/:id', rbac_middleware_1.requireAdmin, admin_controller_1.updateUser);
router.get('/admin/users/:id/quota-history', rbac_middleware_1.requireAdmin, admin_controller_1.getUserQuotaHistory);
router.get('/admin/quota-history', rbac_middleware_1.requireAdmin, admin_controller_1.getUserQuotaHistory);
// End User Auth & Operation Endpoints
router.post('/user/login', user_controller_1.userLogin);
router.post('/user/reset-password', rbac_middleware_1.requireUser, user_controller_1.resetUserPassword);
// Contact Book & Group Management Endpoints
router.get('/user/contacts/groups', rbac_middleware_1.requireUser, contact_controller_1.getContactGroups);
router.post('/user/contacts/groups', rbac_middleware_1.requireUser, contact_controller_1.createContactGroup);
router.delete('/user/contacts/groups/:id', rbac_middleware_1.requireUser, contact_controller_1.deleteContactGroup);
router.get('/user/contacts', rbac_middleware_1.requireUser, contact_controller_1.getContacts);
router.post('/user/contacts', rbac_middleware_1.requireUser, contact_controller_1.createContact);
router.post('/user/contacts/import', rbac_middleware_1.requireUser, contact_controller_1.importContacts);
router.delete('/user/contacts/:id', rbac_middleware_1.requireUser, contact_controller_1.deleteContacts);
router.post('/user/contacts/bulk-delete', rbac_middleware_1.requireUser, contact_controller_1.deleteContacts);
// Session & Mode Management
router.post('/user/session/start', rbac_middleware_1.requireUser, user_controller_1.startSession);
router.get('/user/session/qr', rbac_middleware_1.requireUser, user_controller_1.getSessionQr);
router.post('/user/session/switch-mode', rbac_middleware_1.requireUser, user_controller_1.switchMode);
router.post('/user/session/logout', rbac_middleware_1.requireUser, user_controller_1.logoutSession);
// Message Dispatching, Multi-Media Campaigns & Usage Logs
router.post('/user/send', rbac_middleware_1.requireUser, user_controller_1.sendMessage);
router.post('/user/send/bulk', rbac_middleware_1.requireUser, user_controller_1.sendBulkMessages);
router.post('/user/send/photo', rbac_middleware_1.requireUser, user_controller_1.sendPhoto);
router.post('/user/send/video', rbac_middleware_1.requireUser, user_controller_1.sendVideo);
router.post('/user/send/document', rbac_middleware_1.requireUser, user_controller_1.sendDocument);
router.post('/user/campaigns/dispatch', rbac_middleware_1.requireUser, user_controller_1.dispatchCampaign);
router.get('/user/campaigns', rbac_middleware_1.requireUser, user_controller_1.getCampaignHistory);
router.get('/user/usage', rbac_middleware_1.requireUser, user_controller_1.getUserUsage);
router.get('/user/quota-history', rbac_middleware_1.requireUser, user_controller_1.getUserQuotaHistory);
// Official Meta WhatsApp Business Cloud API & Evolution Config Routes
router.post('/user/meta-business/config', rbac_middleware_1.requireUser, user_controller_1.saveMetaBusinessConfig);
router.get('/user/meta-business/config', rbac_middleware_1.requireUser, user_controller_1.getMetaBusinessConfig);
router.post('/user/meta-business/disconnect', rbac_middleware_1.requireUser, user_controller_1.disconnectMetaBusinessConfig);
router.get('/user/mode3/templates', rbac_middleware_1.requireUser, user_controller_1.getMode3Templates);
router.get('/user/mode3/eligibility', rbac_middleware_1.requireUser, user_controller_1.getMode3Eligibility);
exports.default = router;
