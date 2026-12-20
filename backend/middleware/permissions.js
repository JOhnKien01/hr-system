const { pool } = require('../config/db');
const { mergePermissions, hasPermission } = require('../utils/permissions');

async function loadEffectivePermissions(user) {
  if (!user?.id) return null;
  const [overrides] = await pool.execute(
    'SELECT module, action, allowed FROM user_permissions WHERE user_id = ?',
    [user.id]
  );
  return mergePermissions(user.role, overrides);
}

function requirePermission(module, action) {
  return async (req, res, next) => {
    try {
      const effective = await loadEffectivePermissions(req.user);
      if (!effective || !hasPermission(effective, module, action)) {
        return res.status(403).json({ error: 'You do not have permission to perform this action.' });
      }
      req.permissions = effective;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

// Allows the request when the user holds at least one of the listed checks.
// Used by endpoints shared between pages (for example the employee roster that
// both the Dashboard and the Plantilla Employees page read), so access through
// one page's permission does not depend on another page's permission.
function requireAnyPermission(checks) {
  const list = Array.isArray(checks) ? checks : [];
  return async (req, res, next) => {
    try {
      const effective = await loadEffectivePermissions(req.user);
      if (!effective || !list.some(({ module, action }) => hasPermission(effective, module, action))) {
        return res.status(403).json({ error: 'You do not have permission to perform this action.' });
      }
      req.permissions = effective;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

// Admin-only gate for actions that must not be delegated through a per-user
// permission override (currently: creating a new plantilla position).
function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Only an administrator can perform this action.' });
  }
  return next();
}

function inferEmployeePermission(req) {
  const rawPath = String(req.path || '');
  const path = rawPath.toLowerCase();
  const method = String(req.method || 'GET').toUpperCase();
  const body = req.body || {};

  let module = 'employees';
  if (path.includes('/leave')) module = 'leave';
  else if (path.includes('/contract')) module = 'contracts';
  else if (path.includes('/positions') || path.includes('/plantilla') || path.includes('/position-history') || path.includes('/organizational-units')) module = 'plantilla';
  // 'reports' module was removed (no dedicated enforcement); dashboard/report
  // endpoints fall through to the employees module.

  // Module-specific contract handling.
  if (module === 'contracts') {
    if (path.includes('/service-records')) {
      if (method === 'GET') return { module, action: 'contractServiceRecordsView' };
      if (method === 'PUT' || method === 'PATCH') return { module, action: 'contractServiceRecordsEdit' };
      if (method === 'DELETE') return { module, action: 'contractServiceRecordsDelete' };
      return { module, action: 'contractServiceRecordsView' };
    }
    if (path.includes('/decision')) return { module, action: 'contractDecision' };
    if (path.includes('/history')) {
      if (method === 'GET') return { module, action: 'contractHistoryView' };
    }
  }

  // Restore endpoints.
  if (path.includes('/restore')) {
    return { module, action: 'restore' };
  }
  // Archive endpoints.
  if (path.includes('/archive')) {
    if (method === 'GET') return { module, action: 'view' };
    return { module, action: 'archive' };
  }
  // Trash endpoints.
  if (path.includes('/trash')) {
    if (method === 'GET') return { module, action: 'view' };
    if (path.includes('/purge')) return { module, action: 'delete' };
    return { module, action: 'delete' };
  }
  // Permanent purge.
  if (path.includes('/permanent')) {
    return { module, action: 'delete' };
  }

  // Employee service records.
  if (path.includes('/service-record')) {
    if (path.includes('/separation')) {
      if (method === 'GET') return { module, action: 'serviceRecordsView' };
      return { module, action: 'serviceRecordsSeparation' };
    }
    if (path.includes('/void')) {
      return { module, action: 'serviceRecordsVoid' };
    }
    if (method === 'GET') return { module, action: 'serviceRecordsView' };
    if (method === 'POST') {
      const actionType = String(body?.personnelActionType || body?.personnel_action_type || '').toUpperCase();
      if (actionType === 'PROMOTION') return { module, action: 'promote' };
      if (actionType === 'STEP_INCREMENT' || actionType === 'STEP INCREMENT') return { module, action: 'stepIncrement' };
      if (body?.plantillaId || body?.plantilla_id) return { module, action: 'promote' };
      if (body?.step !== undefined && body?.step !== null && body?.step !== '') return { module, action: 'stepIncrement' };
      return { module, action: 'serviceRecordsAdd' };
    }
    if (method === 'PUT' || method === 'PATCH') return { module, action: 'serviceRecordsEdit' };
    if (method === 'DELETE') return { module, action: 'serviceRecordsVoid' };
    return { module, action: 'serviceRecordsView' };
  }

  // Suspensions.
  if (path.includes('/suspensions')) {
    if (path.includes('/remove')) return { module, action: 'removeSuspension' };
    if (method === 'GET') return { module, action: 'suspensionsView' };
    if (method === 'POST') return { module, action: 'createSuspension' };
    if (method === 'PUT' || method === 'PATCH') return { module, action: 'updateSuspension' };
    if (method === 'DELETE') return { module, action: 'deleteSuspension' };
    return { module, action: 'suspensionsView' };
  }

  // Leave ledger. These endpoints are mounted under the employees router but
  // their permissions live on the employees module, so reset the module here
  // instead of inheriting 'leave' from the '/leave' substring check above.
  if (path.includes('/leave-ledger')) {
    module = 'employees';
    if (method === 'GET') return { module, action: 'leaveLedgerView' };
    if (method === 'POST') return { module, action: 'leaveLedgerAdd' };
    if (method === 'PUT' || method === 'PATCH') return { module, action: 'leaveLedgerEdit' };
    if (method === 'DELETE') return { module, action: 'leaveLedgerDelete' };
    return { module, action: 'leaveLedgerView' };
  }

  // Certificates.
  if (path.includes('/certificates')) {
    if (method === 'GET') return { module, action: 'certificatesView' };
    if (method === 'POST') return { module, action: 'certificatesCreate' };
    if (method === 'DELETE') return { module, action: 'certificatesDelete' };
    return { module, action: 'certificatesView' };
  }

  // Leave entitlements (settings) -> leave module.
  if (path.includes('/leave-entitlements')) {
    if (method === 'GET') return { module: 'leave', action: 'view' };
    return { module: 'leave', action: 'edit' };
  }

  // Default method mapping.
  let action = 'view';
  if (method === 'POST') {
    action = 'create';
  } else if (method === 'PUT' || method === 'PATCH') {
    action = 'edit';
  } else if (method === 'DELETE') {
    action = 'delete';
  } else {
    action = 'view';
  }

  return { module, action };
}

async function enforceEmployeePermissions(req, res, next) {
  if (!req.user) return next();
  const path = String(req.path || '').toLowerCase();
  // These are gated by dedicated permissions (settings module) instead.
  if (path.includes('/settings/retirement') || path.includes('leave-entitlements') || path.includes('leave-accruals')) {
    return next();
  }
  try {
    const { module, action } = inferEmployeePermission(req);
    const effective = await loadEffectivePermissions(req.user);
    if (!effective || !hasPermission(effective, module, action)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    req.permissions = effective;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = { requirePermission, requireAnyPermission, requireAdmin, loadEffectivePermissions, enforceEmployeePermissions };
