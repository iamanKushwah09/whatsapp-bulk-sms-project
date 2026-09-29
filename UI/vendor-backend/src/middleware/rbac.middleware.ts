import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getCachedLicense } from '../services/phoneHome.service';

export interface VendorAuthenticatedRequest extends Request {
  admin?: { id: number; email: string; name: string; license_id_ref: string };
  user?: { id: number; admin_id: number; email: string; name: string };
}

export function requireAdmin(req: VendorAuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const secret = process.env.JWT_SECRET || 'vendor_backend_jwt_secret_key_2026';
    const decoded = jwt.verify(token, secret) as any;

    if (decoded.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Reseller Admin privileges required' });
    }

    // Verify license status
    const cached = getCachedLicense();
    if (cached && !cached.valid) {
      const st = cached.status || 'revoked';
      const errorMsg = st === 'grace_expired'
        ? '5-day offline grace period has expired because central license server could not be reached. All administrator operations are blocked.'
        : `Instance license is currently ${st.toUpperCase()}. All administrator operations are blocked.`;
      return res.status(403).json({
        error: errorMsg,
        license_status: st,
        license_id: cached.license_id || null,
        blocked: true
      });
    }

    req.admin = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized: Token invalid or expired' });
  }
}

export function requireUser(req: VendorAuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const secret = process.env.JWT_SECRET || 'vendor_backend_jwt_secret_key_2026';
    const decoded = jwt.verify(token, secret) as any;

    if (decoded.role !== 'user') {
      return res.status(403).json({ error: 'Forbidden: User privileges required' });
    }

    // Cascade Revocation Check: If vendor license is revoked/invalid, block all User operations
    const cached = getCachedLicense();
    if (cached && !cached.valid) {
      const st = cached.status || 'revoked';
      const errorMsg = st === 'grace_expired'
        ? '5-day offline grace period has expired because central license server could not be reached. WhatsApp messaging service is blocked.'
        : `Organization license is currently ${st.toUpperCase()}. WhatsApp messaging service is blocked.`;
      return res.status(403).json({
        error: errorMsg,
        license_status: st,
        blocked: true
      });
    }

    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized: Token invalid or expired' });
  }
}

export function requireAnyAuth(req: VendorAuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const secret = process.env.JWT_SECRET || 'vendor_backend_jwt_secret_key_2026';
    const decoded = jwt.verify(token, secret) as any;

    if (decoded.role === 'admin') {
      req.admin = decoded;
    } else if (decoded.role === 'user') {
      req.user = decoded;
    } else {
      return res.status(403).json({ error: 'Forbidden' });
    }

    next();
  } catch (err) {
    return res.status(401).json({ error: 'Unauthorized: Token invalid or expired' });
  }
}
