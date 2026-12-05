const MODULES = {
  employees: {
    label: 'Plantilla Employees',
    description: 'Manage plantilla employee records and personal information.',
    actions: [
      'view', 'create', 'edit', 'delete', 'archive', 'restore',
      'promote', 'stepIncrement', 'createSuspension', 'updateSuspension', 'removeSuspension', 'deleteSuspension', 'updateEmploymentStatus',
      'serviceRecordsView', 'serviceRecordsAdd', 'serviceRecordsEdit', 'serviceRecordsVoid', 'serviceRecordsSeparation',
      'leaveLedgerView', 'leaveLedgerAdd', 'leaveLedgerEdit', 'leaveLedgerDelete',
      'suspensionsView', 'suspensionsAdd', 'suspensionsEdit', 'suspensionsDelete',
      'certificatesView', 'certificatesCreate', 'certificatesDelete',
    ],
    pages: [
      { label: 'Employee Records', actions: ['view', 'create', 'edit', 'delete', 'archive', 'restore'] },
      { label: 'Personnel Actions', actions: ['promote', 'stepIncrement', 'createSuspension', 'updateSuspension', 'removeSuspension', 'deleteSuspension', 'updateEmploymentStatus'] },
      { label: 'Service Records', actions: ['serviceRecordsView', 'serviceRecordsAdd', 'serviceRecordsEdit', 'serviceRecordsVoid', 'serviceRecordsSeparation'] },
      { label: 'Leave Ledger', actions: ['leaveLedgerView', 'leaveLedgerAdd', 'leaveLedgerEdit', 'leaveLedgerDelete'] },
      { label: 'Suspension History', actions: ['suspensionsView', 'suspensionsAdd', 'suspensionsEdit', 'suspensionsDelete'] },
      { label: 'Certificates', actions: ['certificatesView', 'certificatesCreate', 'certificatesDelete'] },
    ],
  },
  contracts: {
    label: 'Contract of Service / Job Order',
    description: 'Manage contract of service and job order records.',
    actions: [
      'view', 'create', 'edit', 'delete', 'archive', 'restore',
      'contractDecision', 'renewContract', 'endContract', 'contractHistoryView',
      'contractServiceRecordsView', 'contractServiceRecordsEdit', 'contractServiceRecordsDelete',
      'certificatesView', 'certificatesCreate', 'certificatesDelete',
    ],
    pages: [
      { label: 'Personnel Records', actions: ['view', 'create', 'edit', 'delete', 'archive', 'restore'] },
      { label: 'Contract Management', actions: ['contractDecision', 'renewContract', 'endContract', 'contractHistoryView'] },
      { label: 'Contract Service Records', actions: ['contractServiceRecordsView', 'contractServiceRecordsEdit', 'contractServiceRecordsDelete'] },
      { label: 'Certificates', actions: ['certificatesView', 'certificatesCreate', 'certificatesDelete'] },
    ],
  },
  leave: {
    label: 'Leave Management',
    description: 'Manage leave applications and leave records.',
    actions: ['view', 'create', 'edit', 'delete'],
    pages: [
      { label: 'Leave Records', actions: ['view', 'create', 'edit', 'delete'] },
    ],
  },
  plantilla: {
    label: 'Positions',
    description: 'Manage plantilla positions and related information.',
    actions: [
      'view', 'create', 'edit', 'delete', 'archive', 'restore',
      'positionHistoryView', 'manualHolderCreate', 'manualHolderEdit', 'manualHolderDelete',
    ],
    pages: [
      { label: 'Position Records', actions: ['view', 'create', 'edit', 'delete', 'archive', 'restore'] },
      { label: 'Position History', actions: ['positionHistoryView', 'manualHolderCreate', 'manualHolderEdit', 'manualHolderDelete'] },
    ],
  },
  reports: {
    label: 'Reports',
    description: 'Access system reports and generated records.',
    actions: ['view'],
    pages: [
      { label: 'Reports', actions: ['view'] },
    ],
  },
  system: {
    label: 'System Records',
    description: 'Access archived records, trash bin, and audit history.',
    actions: ['archiveView', 'archiveRestore', 'trashView', 'trashPurge', 'historyView', 'historyPurge'],
    pages: [
      { label: 'Archives', actions: ['archiveView', 'archiveRestore'] },
      { label: 'Trash Bin', actions: ['trashView', 'trashPurge'] },
      { label: 'History / Audit Logs', actions: ['historyView', 'historyPurge'] },
    ],
  },
  settings: {
    label: 'Settings',
    description: 'Manage retirement settings, leave entitlements, and leave accruals.',
    actions: ['retirementView', 'retirementEdit', 'leaveEntitlementsView', 'leaveEntitlementsEdit', 'leaveAccrualsGenerate'],
    pages: [
      { label: 'Retirement', actions: ['retirementView', 'retirementEdit'] },
      { label: 'Leave Entitlements', actions: ['leaveEntitlementsView', 'leaveEntitlementsEdit'] },
      { label: 'Leave Accruals', actions: ['leaveAccrualsGenerate'] },
    ],
  },
};

const ACCESS_LEVELS = ['viewer', 'contributor', 'editor', 'full', 'custom'];

const ROLES = {
  admin: { label: 'Administrator', description: 'Full control over all modules.' },
  user: { label: 'User', description: 'Standard user account.' },
};

// Role -> module -> access level.
const ROLE_LEVELS = {
  admin: { employees: 'full', contracts: 'full', leave: 'full', plantilla: 'full', reports: 'full', system: 'full', settings: 'full' },
  user: { employees: 'full', contracts: 'full', leave: 'full', plantilla: 'full', reports: 'full', system: 'full', settings: 'full' },
};

function levelActions(module, level) {
  const actions = MODULES[module].actions;
  const viewActions = actions.filter((a) => a === 'view' || /View$/.test(a));
  const set = new Set();
  if (level === 'viewer') viewActions.forEach((a) => set.add(a));
  if (level === 'contributor') { viewActions.forEach((a) => set.add(a)); set.add('create'); }
  if (level === 'editor') { viewActions.forEach((a) => set.add(a)); set.add('create'); set.add('edit'); }
  if (level === 'full') actions.forEach((a) => set.add(a));
  // custom: caller supplies; default empty
  return Object.fromEntries(actions.map((a) => [a, set.has(a)]));
}

function accessLevelFromPermissions(module, perms) {
  const actions = MODULES[module].actions;
  const p = perms || {};
  const allTrue = actions.every((a) => Boolean(p[a]));
  const isViewAction = (a) => a === 'view' || /View$/.test(a);
  const viewGranted = Boolean(p.view);
  const onlyView = actions.every((a) => (isViewAction(a) ? (Boolean(p[a]) || viewGranted) : !p[a]));
  const contributor = Boolean(p.view) && Boolean(p.create) &&
    actions.filter((a) => !['view', 'create'].includes(a)).every((a) => !p[a]);
  const editor = Boolean(p.view) && Boolean(p.create) && Boolean(p.edit) &&
    actions.filter((a) => !['view', 'create', 'edit'].includes(a)).every((a) => !p[a]);

  if (allTrue) return 'full';
  if (editor) return 'editor';
  if (contributor) return 'contributor';
  if (onlyView) return 'viewer';
  return 'custom';
}

function defaultPermissions(role) {
  const levels = ROLE_LEVELS[role] || ROLE_LEVELS.staff;
  const result = {};
  for (const module of Object.keys(MODULES)) {
    result[module] = levelActions(module, levels[module] || 'viewer');
  }
  // Admins always full access.
  if (role === 'admin') {
    for (const module of Object.keys(MODULES)) {
      result[module] = levelActions(module, 'full');
    }
  }
  return result;
}

function mergePermissions(role, overrides) {
  const effective = defaultPermissions(role);
  for (const row of overrides || []) {
    const { module, action, allowed } = row;
    if (!MODULES[module] || !MODULES[module].actions.includes(action)) continue;
    effective[module][action] = Boolean(allowed);
  }
  return effective;
}

function hasPermission(effective, module, action) {
  const mod = effective?.[module];
  if (!mod) return false;
  if (mod[action]) return true;
  // A granted generic 'view' implies every *View action for that module, so
  // "view only" (and legacy rows that only set `view`) can actually view.
  if (/View$/.test(action) || action === 'view') {
    return Boolean(mod.view);
  }
  return false;
}

function permissionsFromLevel(module, level, custom) {
  if (level === 'custom') {
    const actions = MODULES[module].actions;
    const base = Object.fromEntries(actions.map((a) => [a, false]));
    return { ...base, ...(custom || {}) };
  }
  return levelActions(module, level);
}

module.exports = {
  MODULES,
  ACCESS_LEVELS,
  ROLES,
  ROLE_LEVELS,
  levelActions,
  accessLevelFromPermissions,
  defaultPermissions,
  mergePermissions,
  hasPermission,
  permissionsFromLevel,
};
