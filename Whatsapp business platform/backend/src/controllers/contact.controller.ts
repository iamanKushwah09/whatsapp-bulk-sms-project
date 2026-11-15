import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { getDbPool, isFallback, memoryDb } from '../db/connection';
import { formatRecipientNumber } from '../services/metaCloudApi.service';

export async function getGroups(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    let groups: any[] = [];
    if (isFallback()) {
      groups = memoryDb.contact_groups.filter(g => g.user_id === user.id);
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [rows]: any = await pool.query(
          `SELECT g.*, COUNT(c.id) as contact_count 
           FROM contact_groups g
           LEFT JOIN contacts c ON c.group_id = g.id
           WHERE g.user_id = ?
           GROUP BY g.id
           ORDER BY g.id DESC`,
          [user.id]
        );
        groups = rows;
      }
    }

    return res.json({ groups });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch contact groups' });
  }
}

export async function createGroup(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Group name is required' });
    }

    const groupName = name.trim();
    let newId = 0;

    if (isFallback()) {
      newId = memoryDb.contact_groups.length + 1;
      memoryDb.contact_groups.push({
        id: newId,
        user_id: user.id,
        name: groupName,
        created_at: new Date().toISOString()
      });
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [result]: any = await pool.query(
          'INSERT INTO contact_groups (user_id, name) VALUES (?, ?)',
          [user.id, groupName]
        );
        newId = result.insertId;
      }
    }

    return res.json({
      success: true,
      group: { id: newId, user_id: user.id, name: groupName, contact_count: 0 }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to create group' });
  }
}

export async function deleteGroup(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const groupId = Number(req.params.id);
    if (!groupId) return res.status(400).json({ error: 'Invalid group ID' });

    if (isFallback()) {
      memoryDb.contact_groups = memoryDb.contact_groups.filter(g => !(g.id === groupId && g.user_id === user.id));
      memoryDb.contacts = memoryDb.contacts.filter(c => !(c.group_id === groupId && c.user_id === user.id));
    } else {
      const pool = await getDbPool();
      if (pool) {
        await pool.query('DELETE FROM contacts WHERE group_id = ? AND user_id = ?', [groupId, user.id]);
        await pool.query('DELETE FROM contact_groups WHERE id = ? AND user_id = ?', [groupId, user.id]);
      }
    }

    return res.json({ success: true, message: 'Group deleted successfully' });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to delete group' });
  }
}

export async function getContacts(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const groupId = req.query.group_id ? Number(req.query.group_id) : null;
    let contacts: any[] = [];

    if (isFallback()) {
      contacts = memoryDb.contacts.filter(c => {
        if (c.user_id !== user.id) return false;
        if (groupId) return c.group_id === groupId;
        return true;
      });
    } else {
      const pool = await getDbPool();
      if (pool) {
        if (groupId) {
          const [rows]: any = await pool.query(
            'SELECT * FROM contacts WHERE user_id = ? AND group_id = ? ORDER BY id DESC LIMIT 500',
            [user.id, groupId]
          );
          contacts = rows;
        } else {
          const [rows]: any = await pool.query(
            'SELECT * FROM contacts WHERE user_id = ? ORDER BY id DESC LIMIT 500',
            [user.id]
          );
          contacts = rows;
        }
      }
    }

    return res.json({ contacts });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to fetch contacts' });
  }
}

export async function createContact(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { phone_number, name, group_id } = req.body;
    if (!phone_number) {
      return res.status(400).json({ error: 'phone_number is required' });
    }

    const cleanPhone = formatRecipientNumber(phone_number);
    const cleanName = (name || '').trim();
    const gId = group_id ? Number(group_id) : null;

    let newId = 0;
    if (isFallback()) {
      newId = memoryDb.contacts.length + 1;
      memoryDb.contacts.push({
        id: newId,
        user_id: user.id,
        group_id: gId,
        name: cleanName,
        phone_number: cleanPhone,
        created_at: new Date().toISOString()
      });
    } else {
      const pool = await getDbPool();
      if (pool) {
        const [result]: any = await pool.query(
          'INSERT INTO contacts (user_id, group_id, name, phone_number) VALUES (?, ?, ?, ?)',
          [user.id, gId, cleanName, cleanPhone]
        );
        newId = result.insertId;
      }
    }

    return res.json({
      success: true,
      contact: { id: newId, user_id: user.id, group_id: gId, name: cleanName, phone_number: cleanPhone }
    });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to create contact' });
  }
}

export async function importContacts(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const { contacts, group_id } = req.body;
    if (!Array.isArray(contacts) || contacts.length === 0) {
      return res.status(400).json({ error: 'Contacts list must be a non-empty array' });
    }

    const gId = group_id ? Number(group_id) : null;
    let imported = 0;

    const validItems = contacts
      .map((c: any) => ({
        name: (c.name || '').trim(),
        phone: formatRecipientNumber(c.phone_number || c.phone || c.number || '')
      }))
      .filter((c: any) => c.phone.length >= 7);

    if (validItems.length === 0) {
      return res.status(400).json({ error: 'No valid phone numbers found in import list' });
    }

    if (isFallback()) {
      for (const item of validItems) {
        memoryDb.contacts.push({
          id: memoryDb.contacts.length + 1,
          user_id: user.id,
          group_id: gId,
          name: item.name,
          phone_number: item.phone,
          created_at: new Date().toISOString()
        });
        imported++;
      }
    } else {
      const pool = await getDbPool();
      if (pool) {
        const values = validItems.map(item => [user.id, gId, item.name, item.phone]);
        await pool.query(
          'INSERT INTO contacts (user_id, group_id, name, phone_number) VALUES ?',
          [values]
        );
        imported = validItems.length;
      }
    }

    return res.json({ success: true, count: imported, message: `Successfully imported ${imported} contacts.` });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to import contacts' });
  }
}

export async function deleteContact(req: AuthenticatedRequest, res: Response) {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const contactId = Number(req.params.id);
    if (!contactId) return res.status(400).json({ error: 'Invalid contact ID' });

    if (isFallback()) {
      memoryDb.contacts = memoryDb.contacts.filter(c => !(c.id === contactId && c.user_id === user.id));
    } else {
      const pool = await getDbPool();
      if (pool) {
        await pool.query('DELETE FROM contacts WHERE id = ? AND user_id = ?', [contactId, user.id]);
      }
    }

    return res.json({ success: true, message: 'Contact deleted successfully' });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Failed to delete contact' });
  }
}

