import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { isLicenseOperational } from '../services/phoneHome.service';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    email: string;
    name: string;
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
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

    // Global License & Grace Period Check
    const licenseCheck = isLicenseOperational();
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

