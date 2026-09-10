"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getContactGroups = getContactGroups;
exports.createContactGroup = createContactGroup;
exports.deleteContactGroup = deleteContactGroup;
exports.getContacts = getContacts;
exports.createContact = createContact;
exports.importContacts = importContacts;
exports.deleteContacts = deleteContacts;
const connection_1 = require("../db/connection");
// Phone number sanitization helper (E.164 compatible or standard numeric format)
function cleanPhoneNumber(raw) {
    if (!raw)
        return '';
    // Remove all non-digits except +
    let cleaned = raw.replace(/[^\d+]/g, '');
    if (cleaned.startsWith('+')) {
        cleaned = cleaned.substring(1);
    }
    // If 10 digits (Indian standard), prepend 91 default country code
    if (cleaned.length === 10) {
        cleaned = '91' + cleaned;
    }
    return cleaned;
}
// ─── 1. Get All Contact Groups for User ──────────────────────────────────────
async function getContactGroups(req, res) {
    try {
        const user = req.user;
        if (!user)
            return res.status(401).json({ error: 'Unauthorized' });
        let groups = [];
        if ((0, connection_1.isFallback)()) {
            const userGroups = connection_1.fallbackDb.contact_groups.filter(g => g.user_id === user.id);
            groups = userGroups.map(g => {
                const count = connection_1.fallbackDb.contacts.filter(c => c.user_id === user.id && c.group_id === g.id).length;
                return { ...g, contact_count: count };
            });
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [rows] = await pool.query(`SELECT g.*, COUNT(c.id) AS contact_count
           FROM contact_groups g
           LEFT JOIN contacts c ON c.group_id = g.id AND c.user_id = g.user_id
           WHERE g.user_id = ?
           GROUP BY g.id
           ORDER BY g.name ASC`, [user.id]);
                groups = rows;
            }
        }
        return res.json({ groups });
    }
    catch (error) {
        console.error('getContactGroups error:', error);
        return res.status(500).json({ error: error.message || 'Failed to fetch contact groups' });
    }
}
// ─── 2. Create Contact Group ────────────────────────────────────────────────
async function createContactGroup(req, res) {
    try {
        const user = req.user;
        if (!user)
            return res.status(401).json({ error: 'Unauthorized' });
        const { name, description, color } = req.body;
        if (!name || !name.trim()) {
            return res.status(400).json({ error: 'Group name is required' });
        }
        const cleanName = name.trim();
        const cleanDesc = (description || '').trim();
        const cleanColor = color || '#059669';
        let createdGroup = null;
        if ((0, connection_1.isFallback)()) {
            const exists = connection_1.fallbackDb.contact_groups.find(g => g.user_id === user.id && g.name.toLowerCase() === cleanName.toLowerCase());
            if (exists)
                return res.status(400).json({ error: 'A group with this name already exists' });
            createdGroup = {
                id: connection_1.fallbackDb.contact_groups.length + 1,
                user_id: user.id,
                name: cleanName,
                description: cleanDesc,
                color: cleanColor,
                created_at: new Date().toISOString()
            };
            connection_1.fallbackDb.contact_groups.push(createdGroup);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                const [exists] = await pool.query('SELECT id FROM contact_groups WHERE user_id = ? AND LOWER(name) = ?', [user.id, cleanName.toLowerCase()]);
                if (exists.length > 0) {
                    return res.status(400).json({ error: 'A group with this name already exists' });
                }
                const [result] = await pool.query('INSERT INTO contact_groups (user_id, name, description, color) VALUES (?, ?, ?, ?)', [user.id, cleanName, cleanDesc, cleanColor]);
                createdGroup = {
                    id: result.insertId,
                    user_id: user.id,
                    name: cleanName,
                    description: cleanDesc,
                    color: cleanColor
                };
            }
        }
        return res.status(201).json({ message: 'Contact group created successfully', group: createdGroup });
    }
    catch (error) {
        console.error('createContactGroup error:', error);
        return res.status(500).json({ error: error.message || 'Failed to create contact group' });
    }
}
// ─── 3. Delete Contact Group ────────────────────────────────────────────────
async function deleteContactGroup(req, res) {
    try {
        const user = req.user;
        if (!user)
            return res.status(401).json({ error: 'Unauthorized' });
        const groupId = Number(req.params.id);
        if (!groupId)
            return res.status(400).json({ error: 'Valid group ID is required' });
        if ((0, connection_1.isFallback)()) {
            connection_1.fallbackDb.contact_groups = connection_1.fallbackDb.contact_groups.filter(g => !(g.id === groupId && g.user_id === user.id));
            // Unassign contacts in this group
            connection_1.fallbackDb.contacts.forEach(c => {
                if (c.user_id === user.id && c.group_id === groupId) {
                    c.group_id = null;
                }
            });
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query('DELETE FROM contact_groups WHERE id = ? AND user_id = ?', [groupId, user.id]);
            }
        }
        return res.json({ message: 'Contact group deleted successfully' });
    }
    catch (error) {
        console.error('deleteContactGroup error:', error);
        return res.status(500).json({ error: error.message || 'Failed to delete contact group' });
    }
}
// ─── 4. Get Contacts (Search, Group Filter, Paginated) ──────────────────────
async function getContacts(req, res) {
    try {
        const user = req.user;
        if (!user)
            return res.status(401).json({ error: 'Unauthorized' });
        const { group_id, search, limit = '200', offset = '0' } = req.query;
        const searchStr = typeof search === 'string' ? search.trim().toLowerCase() : '';
        const targetGroupId = group_id ? Number(group_id) : null;
        const numLimit = Math.min(Number(limit) || 200, 1000);
        const numOffset = Number(offset) || 0;
        let contacts = [];
        let totalCount = 0;
        if ((0, connection_1.isFallback)()) {
            let filtered = connection_1.fallbackDb.contacts.filter(c => c.user_id === user.id);
            if (targetGroupId) {
                filtered = filtered.filter(c => c.group_id === targetGroupId);
            }
            if (searchStr) {
                filtered = filtered.filter(c => c.name.toLowerCase().includes(searchStr) || c.phone_number.includes(searchStr));
            }
            totalCount = filtered.length;
            contacts = filtered.slice(numOffset, numOffset + numLimit);
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                let whereClause = 'WHERE c.user_id = ?';
                const params = [user.id];
                if (targetGroupId) {
                    whereClause += ' AND c.group_id = ?';
                    params.push(targetGroupId);
                }
                if (searchStr) {
                    whereClause += ' AND (LOWER(c.name) LIKE ? OR c.phone_number LIKE ?)';
                    params.push(`%${searchStr}%`, `%${searchStr}%`);
                }
                const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM contacts c ${whereClause}`, params);
                totalCount = countRows[0]?.total || 0;
                const [rows] = await pool.query(`SELECT c.*, g.name AS group_name, g.color AS group_color
           FROM contacts c
           LEFT JOIN contact_groups g ON g.id = c.group_id
           ${whereClause}
           ORDER BY c.id DESC
           LIMIT ? OFFSET ?`, [...params, numLimit, numOffset]);
                contacts = rows;
            }
        }
        return res.json({ contacts, total: totalCount, limit: numLimit, offset: numOffset });
    }
    catch (error) {
        console.error('getContacts error:', error);
        return res.status(500).json({ error: error.message || 'Failed to fetch contacts' });
    }
}
// ─── 5. Create or Edit a Single Contact ─────────────────────────────────────
async function createContact(req, res) {
    try {
        const user = req.user;
        if (!user)
            return res.status(401).json({ error: 'Unauthorized' });
        const { id, name, phone_number, email, group_id, custom_fields } = req.body;
        if (!phone_number) {
            return res.status(400).json({ error: 'Phone number is required' });
        }
        const cleanPhone = cleanPhoneNumber(phone_number);
        if (!cleanPhone || cleanPhone.length < 7) {
            return res.status(400).json({ error: 'Please enter a valid phone number (min 7 digits)' });
        }
        const cleanName = (name || cleanPhone).trim();
        const cleanEmail = email ? email.trim().toLowerCase() : null;
        const targetGroupId = group_id ? Number(group_id) : null;
        const customFieldsJson = custom_fields ? JSON.stringify(custom_fields) : null;
        if (id) {
            // Edit existing
            if ((0, connection_1.isFallback)()) {
                const contact = connection_1.fallbackDb.contacts.find(c => c.id === Number(id) && c.user_id === user.id);
                if (!contact)
                    return res.status(404).json({ error: 'Contact not found' });
                contact.name = cleanName;
                contact.phone_number = cleanPhone;
                contact.email = cleanEmail;
                contact.group_id = targetGroupId;
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    await pool.query(`UPDATE contacts 
             SET name = ?, phone_number = ?, email = ?, group_id = ?, custom_fields = ?
             WHERE id = ? AND user_id = ?`, [cleanName, cleanPhone, cleanEmail, targetGroupId, customFieldsJson, id, user.id]);
                }
            }
            return res.json({ message: 'Contact updated successfully' });
        }
        else {
            // Create new
            let createdId = 0;
            if ((0, connection_1.isFallback)()) {
                createdId = connection_1.fallbackDb.contacts.length + 1;
                connection_1.fallbackDb.contacts.push({
                    id: createdId,
                    user_id: user.id,
                    group_id: targetGroupId,
                    name: cleanName,
                    phone_number: cleanPhone,
                    email: cleanEmail,
                    custom_fields: customFieldsJson,
                    created_at: new Date().toISOString()
                });
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [result] = await pool.query(`INSERT INTO contacts (user_id, group_id, name, phone_number, email, custom_fields)
             VALUES (?, ?, ?, ?, ?, ?)`, [user.id, targetGroupId, cleanName, cleanPhone, cleanEmail, customFieldsJson]);
                    createdId = result.insertId;
                }
            }
            return res.status(201).json({ message: 'Contact added successfully', contact_id: createdId });
        }
    }
    catch (error) {
        console.error('createContact error:', error);
        return res.status(500).json({ error: error.message || 'Failed to save contact' });
    }
}
// ─── 6. Bulk Import Contacts (from CSV / Array) ──────────────────────────────
async function importContacts(req, res) {
    try {
        const user = req.user;
        if (!user)
            return res.status(401).json({ error: 'Unauthorized' });
        const { contacts, group_id, group_name } = req.body;
        if (!Array.isArray(contacts) || contacts.length === 0) {
            return res.status(400).json({ error: 'contacts must be a non-empty array of items' });
        }
        let targetGroupId = group_id ? Number(group_id) : null;
        // If a new group name was supplied for this import, create the group first
        if (!targetGroupId && group_name && group_name.trim()) {
            const cleanGName = group_name.trim();
            if ((0, connection_1.isFallback)()) {
                const newG = {
                    id: connection_1.fallbackDb.contact_groups.length + 1,
                    user_id: user.id,
                    name: cleanGName,
                    description: 'Imported via CSV',
                    color: '#2563eb',
                    created_at: new Date().toISOString()
                };
                connection_1.fallbackDb.contact_groups.push(newG);
                targetGroupId = newG.id;
            }
            else {
                const pool = await (0, connection_1.getDbPool)();
                if (pool) {
                    const [gRes] = await pool.query('INSERT INTO contact_groups (user_id, name, description, color) VALUES (?, ?, ?, ?)', [user.id, cleanGName, 'Imported via CSV', '#2563eb']);
                    targetGroupId = gRes.insertId;
                }
            }
        }
        let insertedCount = 0;
        let skippedCount = 0;
        const phoneSet = new Set();
        const validRows = [];
        for (const item of contacts) {
            const rawPhone = item.phone || item.phone_number || item.mobile || item.number || '';
            const cleanPhone = cleanPhoneNumber(String(rawPhone));
            if (!cleanPhone || cleanPhone.length < 7) {
                skippedCount++;
                continue;
            }
            // Skip duplicates in same payload
            if (phoneSet.has(cleanPhone)) {
                skippedCount++;
                continue;
            }
            phoneSet.add(cleanPhone);
            const name = (item.name || item.fullName || item.contact_name || cleanPhone).trim();
            const email = item.email ? String(item.email).trim().toLowerCase() : null;
            const custom = item.custom || item.custom_fields || null;
            validRows.push({ name, phone: cleanPhone, email, custom });
        }
        if ((0, connection_1.isFallback)()) {
            for (const row of validRows) {
                connection_1.fallbackDb.contacts.push({
                    id: connection_1.fallbackDb.contacts.length + 1,
                    user_id: user.id,
                    group_id: targetGroupId,
                    name: row.name,
                    phone_number: row.phone,
                    email: row.email,
                    custom_fields: row.custom ? JSON.stringify(row.custom) : null,
                    created_at: new Date().toISOString()
                });
                insertedCount++;
            }
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool && validRows.length > 0) {
                const values = [];
                const placeholders = [];
                for (const row of validRows) {
                    placeholders.push('(?, ?, ?, ?, ?, ?)');
                    values.push(user.id, targetGroupId, row.name, row.phone, row.email, row.custom ? JSON.stringify(row.custom) : null);
                }
                const query = `
          INSERT INTO contacts (user_id, group_id, name, phone_number, email, custom_fields)
          VALUES ${placeholders.join(', ')}
        `;
                await pool.query(query, values);
                insertedCount = validRows.length;
            }
        }
        return res.json({
            success: true,
            message: `Successfully imported ${insertedCount} contact(s). ${skippedCount > 0 ? `(${skippedCount} invalid/duplicate numbers skipped)` : ''}`,
            imported_count: insertedCount,
            skipped_count: skippedCount,
            group_id: targetGroupId
        });
    }
    catch (error) {
        console.error('importContacts error:', error);
        return res.status(500).json({ error: error.message || 'Failed to import contacts' });
    }
}
// ─── 7. Delete Single or Multiple Contacts ──────────────────────────────────
async function deleteContacts(req, res) {
    try {
        const user = req.user;
        if (!user)
            return res.status(401).json({ error: 'Unauthorized' });
        const { ids } = req.body;
        let targetIds = [];
        if (req.params.id) {
            targetIds = [Number(req.params.id)];
        }
        else if (Array.isArray(ids)) {
            targetIds = ids.map(id => Number(id)).filter(id => !isNaN(id) && id > 0);
        }
        if (targetIds.length === 0) {
            return res.status(400).json({ error: 'No valid contact IDs provided for deletion' });
        }
        if ((0, connection_1.isFallback)()) {
            connection_1.fallbackDb.contacts = connection_1.fallbackDb.contacts.filter(c => !(c.user_id === user.id && targetIds.includes(c.id)));
        }
        else {
            const pool = await (0, connection_1.getDbPool)();
            if (pool) {
                await pool.query(`DELETE FROM contacts WHERE user_id = ? AND id IN (${targetIds.map(() => '?').join(',')})`, [user.id, ...targetIds]);
            }
        }
        return res.json({ message: `Successfully deleted ${targetIds.length} contact(s)` });
    }
    catch (error) {
        console.error('deleteContacts error:', error);
        return res.status(500).json({ error: error.message || 'Failed to delete contacts' });
    }
}
