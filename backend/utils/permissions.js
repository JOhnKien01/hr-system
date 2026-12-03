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
};

const ACCESS_LEVELS = ['viewer', 'contributor', 'editor', 'full', 'custom'];

const ROLES = {
  admin: { label: 'Administrator', description: 'Full control over all modules.' },
  user: { label: 'User', description: 'Standard user account.' },
};

// Role -> module -> access level.
const ROLE_LEVELS = {
  admin: { employees: 'full', contracts: 'full', leave: 'full', plantilla: 'full', reports: 'full' },
  user: { employees: 'full', contracts: 'full', leave: 'full', plantilla: 'full', reports: 'full' },
};

function levelActions(module, level) {
  const actions = MODULES[module].actions;
  const set = new Set();
  if (level === 'viewer') set.add('view');
  if (level === 'contributor') { set.add('view'); set.add('create'); }
  if (level === 'editor') { set.add('view'); set.add('create'); set.add('edit'); }
  if (level === 'full') actions.forEach((a) => set.add(a));
  // custom: caller supplies; default empty
  return Object.fromEntries(actions.map((a) => [a, set.has(a)]));
}

function accessLevelFromPermissions(module, perms) {
  const actions = MODULES[module].actions;
  const p = perms || {};
  const allTrue = actions.every((a) => Boolean(p[a]));
  const onlyView = actions.every((a) => (a === 'view' ? Boolean(p[a]) : !p[a]));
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
  return Boolean(effective?.[module]?.[action]);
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
