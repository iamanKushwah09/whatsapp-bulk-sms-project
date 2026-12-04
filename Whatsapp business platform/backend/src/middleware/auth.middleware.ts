import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { isLicenseOperational, loadUserLicenseFromDb } from '../services/phoneHome.service';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    email: string;
    name: string;
  };
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized. Authentication token missing.' });
    }

    const token = authHeader.split(' ')[1];
    const secret = process.env.JWT_SECRET || 'wa_cloud_standalone_super_secure_jwt_key_2026';

    const decoded = jwt.verify(token, secret) as any;
    req.user = {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name
    };

    // Ensure this user's license is loaded into memory & check operational status
    await loadUserLicenseFromDb(decoded.id);
    const licenseCheck = isLicenseOperational(decoded.id);
    if (!licenseCheck.ok) {
      return res.status(403).json({
        error: licenseCheck.reason,
        license_locked: true
      });
    }

    next();
  } catch (error: any) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }
}

