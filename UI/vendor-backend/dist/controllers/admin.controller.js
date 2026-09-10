"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminLogin = adminLogin;
exports.createUser = createUser;
exports.listUsers = listUsers;
exports.updateUser = updateUser;
exports.getUserQuotaHistory = getUserQuotaHistory;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const connection_1 = require("../db/connection");
const phoneHome_service_1 = require("../services/phoneHome.service");
async function adminLogin(req, res) {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required' });
        }
        let adminRecord = null;
        if ((0, connection_1.isFallback)()) {
            adminRecord = connection_1.fallbackDb.admins.find(a => a.email === email);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM admins WHERE email = ?', [email]);
                if (rows.length > 0)
                    adminRecord = rows[0];
            }
        }
        if (!adminRecord) {
            return res.status(401).json({ error: 'Invalid reseller admin credentials' });
        }
        if (adminRecord.status === 'suspended') {
            return res.status(403).json({ error: 'Admin account is suspended' });
        }
        const isValidPassword = await bcryptjs_1.default.compare(password, adminRecord.password_hash);
        if (!isValidPassword) {
            return res.status(401).json({ error: 'Invalid reseller admin credentials' });
        }
        const secret = process.env.JWT_SECRET || 'vendor_backend_jwt_secret_key_2026';
        const token = jsonwebtoken_1.default.sign({
            id: adminRecord.id,
            email: adminRecord.email,
            name: adminRecord.name,
            license_id_ref: adminRecord.license_id_ref,
            role: 'admin'
        }, secret, { expiresIn: '1d' });
        const cached = (0, phoneHome_service_1.getCachedLicense)();
        return res.json({
            message: 'Admin login successful',
            token,
            admin: { id: adminRecord.id, name: adminRecord.name, email: adminRecord.email },
            license: {
                valid: Boolean(cached?.valid),
                status: cached?.status || 'active',
                license_id: cached?.license_id || null
            }
        });
    }
    catch (error) {
        return res.status(500).json({ error: 'Admin login error' });
    }
}
async function logUserQuotaHistory(data) {
    try {
        if ((0, connection_1.isFallback)()) {
            connection_1.fallbackDb.user_quota_history.push({
                id: connection_1.fallbackDb.user_quota_history.length + 1,
                ...data,
                created_at: new Date().toISOString()
            });
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query(`INSERT INTO user_quota_history 
           (admin_id, user_id, user_name, user_email, sms_assigned, validity_days, expires_at, previous_allocated, new_allocated, action_type, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
                    data.admin_id,
                    data.user_id,
                    data.user_name,
                    data.user_email,
                    data.sms_assigned,
                    data.validity_days,
                    data.expires_at,
                    data.previous_allocated,
                    data.new_allocated,
                    data.action_type,
                    data.reason || null
                ]);
            }
        }
    }
    catch (err) {
        console.error('Failed to log user quota history:', err);
    }
}
async function createUser(req, res) {
    try {
        const admin = req.admin;
        if (!admin)
            return res.status(401).json({ error: 'Unauthorized' });
        const { name, email, password, sms_quota_allocated, validity_days } = req.body;
        if (!name || !email || !password) {
            return res.status(400).json({ error: 'Name, email, and password are required' });
        }
        const cachedLicense = (0, phoneHome_service_1.getCachedLicense)();
        const maxUsers = cachedLicense?.max_users || 5;
        const masterQuota = cachedLicense?.sms_quota_total || 1000;
        let currentUserCount = 0;
        let currentlyAllocated = 0;
        if ((0, connection_1.isFallback)()) {
            currentUserCount = connection_1.fallbackDb.users.filter(u => u.admin_id === admin.id).length;
            currentlyAllocated = connection_1.fallbackDb.users
                .filter(u => u.admin_id === admin.id)
                .reduce((sum, u) => sum + (u.sms_quota_allocated || 0), 0);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [uCount] = await pool.query('SELECT COUNT(*) as count FROM users WHERE admin_id = ?', [admin.id]);
                currentUserCount = uCount[0]?.count || 0;
                const [allocSum] = await pool.query('SELECT SUM(sms_quota_allocated) as total_alloc FROM users WHERE admin_id = ?', [admin.id]);
                currentlyAllocated = Number(allocSum[0]?.total_alloc || 0);
            }
        }
        if (currentUserCount >= maxUsers) {
            return res.status(403).json({
                error: `User count limit reached (${currentUserCount}/${maxUsers}). Please upgrade your license to add more users.`
            });
        }
        const quotaToAllocate = Number(sms_quota_allocated) || 100;
        const availableToAssign = Math.max(0, masterQuota - currentlyAllocated);
        if (quotaToAllocate > availableToAssign) {
            return res.status(403).json({
                error: `Cannot allocate ${quotaToAllocate} SMS. Your available unassigned license balance is only ${availableToAssign} SMS (${currentlyAllocated}/${masterQuota} already allocated across clients). Please upgrade your license from Super Admin.`
            });
        }
        const validDays = Number(validity_days) > 0 ? Number(validity_days) : 30;
        const expiresDate = new Date(Date.now() + validDays * 24 * 60 * 60 * 1000);
        const expires_at = expiresDate.toISOString().slice(0, 19).replace('T', ' ');
        const password_hash = await bcryptjs_1.default.hash(password, 10);
        const newUserRecord = {
            id: (0, connection_1.isFallback)() ? connection_1.fallbackDb.users.length + 1 : undefined,
            admin_id: admin.id,
            name,
            email,
            password_hash,
            sms_quota_allocated: quotaToAllocate,
            sms_quota_used: 0,
            validity_days: validDays,
            expires_at,
            status: 'active',
            must_reset_password: 1,
            created_at: new Date().toISOString()
        };
        if ((0, connection_1.isFallback)()) {
            const exists = connection_1.fallbackDb.users.find(u => u.email === email);
            if (exists)
                return res.status(400).json({ error: 'User email already registered' });
            connection_1.fallbackDb.users.push(newUserRecord);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [exists] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
                if (exists.length > 0)
                    return res.status(400).json({ error: 'User email already registered' });
                const [result] = await pool.query(`INSERT INTO users (admin_id, name, email, password_hash, sms_quota_allocated, sms_quota_used, validity_days, expires_at, status, must_reset_password)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?, 'active', 1)`, [admin.id, name, email, password_hash, quotaToAllocate, validDays, expires_at]);
                newUserRecord.id = result.insertId;
            }
        }
        await logUserQuotaHistory({
            admin_id: admin.id,
            user_id: Number(newUserRecord.id),
            user_name: name,
            user_email: email,
            sms_assigned: quotaToAllocate,
            validity_days: validDays,
            expires_at,
            previous_allocated: 0,
            new_allocated: quotaToAllocate,
            action_type: 'created',
            reason: `Account created with ${quotaToAllocate} SMS for ${validDays} days validity`
        });
        return res.status(201).json({
            message: 'User created successfully',
            user: {
                id: newUserRecord.id,
                admin_id: admin.id,
                name,
                email,
                sms_quota_allocated: quotaToAllocate,
                sms_quota_used: 0,
                validity_days: validDays,
                expires_at,
                days_remaining: validDays,
                is_expired: false,
                status: 'active',
                must_reset_password: true
            }
        });
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to create user' });
    }
}
async function listUsers(req, res) {
    try {
        const admin = req.admin;
        if (!admin)
            return res.status(401).json({ error: 'Unauthorized' });
        let usersList = [];
        if ((0, connection_1.isFallback)()) {
            usersList = connection_1.fallbackDb.users.filter(u => u.admin_id === admin.id);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT id, admin_id, name, email, sms_quota_allocated, sms_quota_used, validity_days, expires_at, status, must_reset_password, created_at FROM users WHERE admin_id = ? ORDER BY id DESC', [admin.id]);
                usersList = rows;
            }
        }
        const now = Date.now();
        const enrichedUsers = usersList.map(u => {
            let daysRemaining = 0;
            let isExpired = false;
            if (u.expires_at) {
                const diffMs = new Date(u.expires_at).getTime() - now;
                daysRemaining = Math.max(0, Math.ceil(diffMs / (24 * 3600 * 1000)));
                isExpired = diffMs < 0;
            }
            return {
                ...u,
                validity_days: u.validity_days || 30,
                days_remaining: daysRemaining,
                is_expired: isExpired
            };
        });
        const cached = (0, phoneHome_service_1.getCachedLicense)();
        const masterQuota = cached?.sms_quota_total || 1000;
        const totalAllocated = enrichedUsers.reduce((sum, u) => sum + (Number(u.sms_quota_allocated) || 0), 0);
        const totalUsed = enrichedUsers.reduce((sum, u) => sum + (Number(u.sms_quota_used) || 0), 0);
        const unassignedQuota = Math.max(0, masterQuota - totalAllocated);
        return res.json({
            users: enrichedUsers,
            license_limits: {
                max_users: cached?.max_users || 5,
                sms_quota_total: masterQuota,
                sms_quota_allocated_total: totalAllocated,
                sms_quota_unassigned: unassignedQuota,
                sms_quota_used_total: totalUsed,
                current_users_count: enrichedUsers.length,
                allowed_modes: cached?.allowed_modes || []
            }
        });
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to list users' });
    }
}
async function updateUser(req, res) {
    try {
        const admin = req.admin;
        if (!admin)
            return res.status(401).json({ error: 'Unauthorized' });
        const userId = Number(req.params.id);
        const { status, sms_quota_allocated, validity_days, extension_days } = req.body;
        const cachedLicense = (0, phoneHome_service_1.getCachedLicense)();
        const masterQuota = cachedLicense?.sms_quota_total || 1000;
        let targetUser = null;
        if ((0, connection_1.isFallback)()) {
            targetUser = connection_1.fallbackDb.users.find(u => u.id === userId && u.admin_id === admin.id);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query('SELECT * FROM users WHERE id = ? AND admin_id = ?', [userId, admin.id]);
                if (rows.length > 0)
                    targetUser = rows[0];
            }
        }
        if (!targetUser) {
            return res.status(404).json({ error: 'User not found or access denied' });
        }
        if (sms_quota_allocated !== undefined) {
            let otherAllocated = 0;
            if ((0, connection_1.isFallback)()) {
                otherAllocated = connection_1.fallbackDb.users
                    .filter(u => u.admin_id === admin.id && u.id !== userId)
                    .reduce((sum, u) => sum + (Number(u.sms_quota_allocated) || 0), 0);
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [allocSum] = await pool.query('SELECT SUM(sms_quota_allocated) as total_alloc FROM users WHERE admin_id = ? AND id != ?', [admin.id, userId]);
                    otherAllocated = Number(allocSum[0]?.total_alloc || 0);
                }
            }
            const availableToAssign = Math.max(0, masterQuota - otherAllocated);
            const requestedQuota = Number(sms_quota_allocated);
            if (requestedQuota > availableToAssign) {
                return res.status(403).json({
                    error: `Cannot set quota to ${requestedQuota} SMS. Available unassigned license balance is only ${availableToAssign} SMS (${otherAllocated}/${masterQuota} allocated to other users). Please upgrade your license.`
                });
            }
        }
        let calculatedExpiresAt = targetUser.expires_at;
        let newValidityDays = targetUser.validity_days || 30;
        if (validity_days !== undefined && Number(validity_days) > 0) {
            newValidityDays = Number(validity_days);
            const exp = new Date(Date.now() + newValidityDays * 24 * 3600 * 1000);
            calculatedExpiresAt = exp.toISOString().slice(0, 19).replace('T', ' ');
        }
        else if (extension_days !== undefined && Number(extension_days) > 0) {
            const ext = Number(extension_days);
            newValidityDays += ext;
            const baseTime = (targetUser.expires_at && new Date(targetUser.expires_at).getTime() > Date.now())
                ? new Date(targetUser.expires_at).getTime()
                : Date.now();
            const exp = new Date(baseTime + ext * 24 * 3600 * 1000);
            calculatedExpiresAt = exp.toISOString().slice(0, 19).replace('T', ' ');
        }
        const prevQuota = Number(targetUser.sms_quota_allocated) || 0;
        const nextQuota = sms_quota_allocated !== undefined ? Number(sms_quota_allocated) : prevQuota;
        const assignedDiff = nextQuota - prevQuota;
        if ((0, connection_1.isFallback)()) {
            if (status)
                targetUser.status = status;
            if (sms_quota_allocated !== undefined)
                targetUser.sms_quota_allocated = nextQuota;
            targetUser.validity_days = newValidityDays;
            targetUser.expires_at = calculatedExpiresAt;
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const updates = ['validity_days = ?', 'expires_at = ?'];
                const params = [newValidityDays, calculatedExpiresAt];
                if (status) {
                    updates.push('status = ?');
                    params.push(status);
                }
                if (sms_quota_allocated !== undefined) {
                    updates.push('sms_quota_allocated = ?');
                    params.push(nextQuota);
                }
                params.push(userId, admin.id);
                const [reslt] = await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ? AND admin_id = ?`, params);
                if (reslt.affectedRows === 0) {
                    return res.status(404).json({ error: 'User not found or access denied' });
                }
            }
        }
        const actionType = assignedDiff > 0 ? 'recharged' : 'updated';
        await logUserQuotaHistory({
            admin_id: admin.id,
            user_id: userId,
            user_name: targetUser.name,
            user_email: targetUser.email,
            sms_assigned: assignedDiff > 0 ? assignedDiff : 0,
            validity_days: newValidityDays,
            expires_at: calculatedExpiresAt || new Date().toISOString(),
            previous_allocated: prevQuota,
            new_allocated: nextQuota,
            action_type: actionType,
            reason: assignedDiff > 0 ? `Recharged +${assignedDiff} SMS (Total: ${nextQuota})` : `Updated quota/validity (${newValidityDays} days)`
        });
        return res.json({
            message: 'User updated successfully',
            userId,
            user: {
                id: userId,
                sms_quota_allocated: nextQuota,
                validity_days: newValidityDays,
                expires_at: calculatedExpiresAt,
                status: status || targetUser.status
            }
        });
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to update user' });
    }
}
async function getUserQuotaHistory(req, res) {
    try {
        const admin = req.admin;
        if (!admin)
            return res.status(401).json({ error: 'Unauthorized' });
        const userId = req.params.id ? Number(req.params.id) : null;
        let history = [];
        if ((0, connection_1.isFallback)()) {
            if (userId) {
                history = connection_1.fallbackDb.user_quota_history.filter(h => h.admin_id === admin.id && h.user_id === userId);
            }
            else {
                history = connection_1.fallbackDb.user_quota_history.filter(h => h.admin_id === admin.id);
            }
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                if (userId) {
                    const [rows] = await pool.query('SELECT * FROM user_quota_history WHERE admin_id = ? AND user_id = ? ORDER BY id DESC', [admin.id, userId]);
                    history = rows;
                }
                else {
                    const [rows] = await pool.query('SELECT * FROM user_quota_history WHERE admin_id = ? ORDER BY id DESC LIMIT 200', [admin.id]);
                    history = rows;
                }
            }
        }
        return res.json({ history });
    }
    catch (error) {
        return res.status(500).json({ error: 'Failed to fetch user quota history' });
    }
}
