const MODULES = {
  dashboard: {
    label: 'Dashboard',
    description: 'View the HR dashboard and its overview, analytics and reports.',
    actions: ['view'],
    pages: [
      {
        label: 'Dashboard',
        description: 'View statistics, organizational overview, employee analytics, birthdays, retirement monitoring, and export the PDF report.',
        actions: ['view'],
      },
    ],
  },
  employees: {
    label: 'Plantilla Employees',
    description: 'Manage plantilla employee records and personal information.',
    actions: [
      'view', 'create', 'edit', 'delete', 'archive', 'restore',
      'promote', 'stepIncrement', 'createSuspension', 'updateSuspension', 'removeSuspension', 'deleteSuspension',
      'serviceRecordsView', 'serviceRecordsAdd', 'serviceRecordsEdit', 'serviceRecordsVoid', 'serviceRecordsSeparation',
      'leaveLedgerView', 'leaveLedgerAdd', 'leaveLedgerEdit', 'leaveLedgerDelete',
      'suspensionsView',
      'certificatesView', 'certificatesCreate', 'certificatesDelete',
    ],
    pages: [
      { label: 'Employee Records', description: 'Open the Plantilla Employees list and Employee Profile, add a new employee, and edit employee details.', actions: ['view', 'create', 'edit'] },
      { label: 'Personnel Actions', description: 'Promote, apply step increments, and create, edit, remove, or delete suspensions.', actions: ['promote', 'stepIncrement', 'createSuspension', 'updateSuspension', 'removeSuspension', 'deleteSuspension'] },
      { label: 'Service Records', description: 'View, add, edit, void, and manage separation on service records.', actions: ['serviceRecordsView', 'serviceRecordsAdd', 'serviceRecordsEdit', 'serviceRecordsVoid', 'serviceRecordsSeparation'] },
      { label: 'Leave Ledger', description: 'View leave balances and add, edit, or delete leave ledger entries.', actions: ['leaveLedgerView', 'leaveLedgerAdd', 'leaveLedgerEdit', 'leaveLedgerDelete'] },
      { label: 'Suspension History', description: 'View the suspension history on an employee profile.', actions: ['suspensionsView'] },
      { label: 'Certificates', description: 'View, generate, and delete employee certificates.', actions: ['certificatesView', 'certificatesCreate', 'certificatesDelete'] },
      { label: 'Archive & Trash Bin', description: 'Archive, restore, move to Trash, and permanently delete Plantilla employee records.', actions: ['archive', 'restore', 'delete'] },
    ],
  },
  contracts: {
    label: 'Contract of Service / Job Order',
    description: 'Manage contract of service and job order records.',
    actions: [
      'view', 'create', 'edit', 'delete', 'archive', 'restore',
      'contractDecision', 'contractHistoryView',
      'contractServiceRecordsView', 'contractServiceRecordsEdit', 'contractServiceRecordsDelete',
      'certificatesView', 'certificatesCreate', 'certificatesDelete',
    ],
    pages: [
      { label: 'Personnel Records', description: 'Open the Contract of Service list and profile, add a contract employee, and edit contract details.', actions: ['view', 'create', 'edit'] },
      { label: 'Contract Management', description: 'Renew or decide on a contract and view its history.', actions: ['contractDecision', 'contractHistoryView'] },
      { label: 'Contract Service Records', description: 'View, edit, and delete contract service records.', actions: ['contractServiceRecordsView', 'contractServiceRecordsEdit', 'contractServiceRecordsDelete'] },
      { label: 'Certificates', description: 'View, generate, and delete contract certificates.', actions: ['certificatesView', 'certificatesCreate', 'certificatesDelete'] },
      { label: 'Archive & Trash Bin', description: 'Archive, restore, move to Trash, and permanently delete contract records.', actions: ['archive', 'restore', 'delete'] },
    ],
  },
  tags: {
    label: 'Employee Tags',
    description: 'Create tags, apply them to Plantilla Employee and COS/JO records, and manage the shared tag list.',
    actions: ['view', 'create', 'assign', 'edit', 'delete'],
    pages: [
      { label: 'Employee Tags', description: 'View the tag list and picker, create and apply tags to records, rename or recolor tags, and delete tags.', actions: ['view', 'create', 'assign', 'edit', 'delete'] },
    ],
  },
  leave: {
    label: 'Leave Management',
    description: 'Manage leave applications and leave records.',
    actions: ['view', 'create', 'edit', 'delete'],
    pages: [
      { label: 'Leave Records', description: 'View, create, edit, and delete leave records.', actions: ['view', 'create', 'edit', 'delete'] },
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
      { label: 'Position Records', description: 'Open the Positions list and position details, add, edit, and delete plantilla positions.', actions: ['view', 'create', 'edit', 'delete'] },
      { label: 'Position History', description: 'View position history and add, edit, or delete manual holders.', actions: ['positionHistoryView', 'manualHolderCreate', 'manualHolderEdit', 'manualHolderDelete'] },
      { label: 'Archive', description: 'Archive and restore plantilla positions.', actions: ['archive', 'restore'] },
    ],
  },
  system: {
    label: 'System Records',
    description: 'Access audit history and history cleanup.',
    actions: ['historyView', 'historyPurge'],
    pages: [
      { label: 'History / Audit Logs', description: 'View the activity log and purge old history.', actions: ['historyView', 'historyPurge'] },
    ],
  },
  settings: {
    label: 'Settings',
    description: 'Manage retirement settings, leave entitlements, and leave accruals.',
    actions: ['retirementView', 'retirementEdit', 'leaveEntitlementsView', 'leaveEntitlementsEdit', 'leaveAccrualsGenerate', 'exportDefaultsView', 'exportDefaultsEdit'],
    pages: [
      { label: 'Retirement', description: 'View and edit retirement settings.', actions: ['retirementView', 'retirementEdit'] },
      { label: 'Export Auto Fill', description: 'View and edit export auto-fill defaults.', actions: ['exportDefaultsView', 'exportDefaultsEdit'] },
      { label: 'Leave Entitlements', description: 'View and edit leave entitlements.', actions: ['leaveEntitlementsView', 'leaveEntitlementsEdit'] },
      { label: 'Leave Accruals', description: 'Generate leave accruals.', actions: ['leaveAccrualsGenerate'] },
    ],
  },
};

const ACCESS_LEVELS = ['viewer', 'contributor', 'editor', 'full', 'custom'];

const ROLES = {
  admin: { label: 'Administrator', description: 'Full control over all modules.' },
  user: { label: 'User', description: 'Standard user account.' },
};

// Role -> module -> access level (a level name, or an action -> boolean map
// for a role whose default is not one of the named levels).
const ROLE_LEVELS = {
  admin: { dashboard: 'full', employees: 'full', contracts: 'full', tags: 'full', leave: 'full', plantilla: 'full', system: 'full', settings: 'full' },
  // Standard users can create and apply tags; renaming/recoloring/deleting the
  // shared tag list stays with admins unless an admin grants it per user.
  user: {
    dashboard: 'full',
    employees: 'full',
    contracts: 'full',
    tags: { view: true, create: true, assign: true, edit: false, delete: false },
    leave: 'full',
    plantilla: 'full',
    system: 'full',
    settings: 'full',
  },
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
  const levels = ROLE_LEVELS[role] || ROLE_LEVELS.user || {};
  const result = {};
  for (const module of Object.keys(MODULES)) {
    const level = levels[module] || 'viewer';
    if (level && typeof level === 'object') {
      const actions = MODULES[module].actions;
      result[module] = Object.fromEntries(actions.map((a) => [a, Boolean(level[a])]));
    } else {
      result[module] = levelActions(module, level);
    }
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
