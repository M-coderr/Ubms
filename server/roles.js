'use strict';
// Roles and permissions. The owner can change any staff member's role from
// Settings > Users & Access. Permissions are checked by the server on every
// request, so hiding a menu in the browser is never the only protection.

const PERMISSIONS = {
  'orders.view':        'See all customer orders',
  'orders.create':      'Place orders on behalf of customers',
  'orders.edit':        'Edit orders before approval',
  'orders.approve':     'Approve or reject orders',
  'production.view':    'See production jobs',
  'production.plan':    'Create job cards (sheet allocation) and assign cycles',
  'production.update':  'Record production step entries (counts, staff, time)',
  'production.costing': 'See production costing register (cost per job)',
  'handwork.view':      'See handwork batches',
  'handwork.update':    'Record handwork piece entries',
  'handwork.costing':   'See handwork costing register',
  'dispatch.manage':    'Dispatch finished orders',
  'billing.view':       'See invoices and payments',
  'billing.manage':     'Create / finalize invoices and record payments',
  'accounting.view':    'See accounts, expenses, profit & loss',
  'accounting.manage':  'Record expenses, purchases, cash and bank entries',
  'inventory.view':     'See raw material stock and paper catalog',
  'inventory.manage':   'Edit stock, paper catalog and rates',
  'payroll.view':       'See attendance and payroll of all staff',
  'payroll.manage':     'Edit attendance, salaries, loans; disburse salary',
  'users.manage':       'Create logins, change roles, reset passwords',
  'settings.manage':    'Change company settings (company details, rates)',
  'ot.approve':         'Approve or reject overtime',
  'face.enroll':        'Register and delete staff faces for face punch',
  'kiosk.use':          'Run the gate face-punch kiosk (punches for whoever it recognises)',
  'self.punch':         'See own punches (made at the face kiosk)',
  'self.payroll':       'See own attendance and payslip',
};

// The kiosk permission is only for the dedicated gate-tablet login.
const ALL = Object.keys(PERMISSIONS).filter(p => p !== 'kiosk.use');
const SELF = ['self.punch', 'self.payroll'];

const ROLES = {
  owner: {
    label: 'Owner / Super Admin',
    permissions: ALL,
  },
  manager: {
    label: 'Operations Manager',
    permissions: [
      'orders.view', 'orders.create', 'orders.edit', 'orders.approve',
      'production.view', 'production.plan', 'production.update', 'production.costing',
      'handwork.view', 'handwork.update', 'handwork.costing',
      'dispatch.manage', 'billing.view', 'inventory.view', 'inventory.manage',
      'payroll.view', 'ot.approve', 'face.enroll', ...SELF,
    ],
  },
  accountant: {
    label: 'Accountant',
    permissions: [
      'orders.view', 'billing.view', 'billing.manage', 'accounting.view', 'accounting.manage',
      'production.costing', 'handwork.costing', 'inventory.view',
      'payroll.view', 'payroll.manage', 'ot.approve', 'face.enroll', ...SELF,
    ],
  },
  sales: {
    label: 'Sales / Order Desk',
    permissions: ['orders.view', 'orders.create', 'orders.edit', 'billing.view', 'inventory.view', ...SELF],
  },
  production_supervisor: {
    label: 'Production Supervisor',
    permissions: [
      'orders.view', 'production.view', 'production.plan', 'production.update',
      'handwork.view', 'dispatch.manage', 'inventory.view', 'ot.approve', ...SELF,
    ],
  },
  operator: {
    label: 'Machine Operator (Cutting / Printing / Punching)',
    permissions: ['production.view', 'production.update', ...SELF],
  },
  handwork_supervisor: {
    label: 'Handwork Supervisor',
    permissions: ['handwork.view', 'handwork.update', ...SELF],
  },
  karigar: {
    label: 'Karigar (Handwork)',
    permissions: [...SELF],
  },
  dispatch: {
    label: 'Dispatch',
    permissions: ['orders.view', 'production.view', 'dispatch.manage', ...SELF],
  },
  staff: {
    label: 'General Staff',
    permissions: [...SELF],
  },
  gate_kiosk: {
    label: 'Gate Tablet (face punch kiosk)',
    permissions: ['kiosk.use'],
  },
  customer: {
    label: 'Customer',
    permissions: [],
  },
};

// Map roles found in the legacy users.json to the new role set.
function roleFromLegacy(member) {
  const r = String(member.role || '').toLowerCase();
  const label = String(member.roleLabel || '').toLowerCase();
  if (label.includes('super')) return 'owner';
  if (r === 'admin') return 'manager';
  if (['printing', 'punching', 'cutting', 'operator'].includes(r)) return 'operator';
  if (r === 'labourer' || r === 'karigar') return 'karigar';
  if (r === 'accountant') return 'accountant';
  return 'staff';
}

function permissionsFor(role) {
  const def = ROLES[role];
  return def ? [...def.permissions] : [];
}

function can(ctx, ...perms) {
  if (!ctx) return false;
  return perms.some(p => ctx.permissions.includes(p));
}

module.exports = { PERMISSIONS, ROLES, roleFromLegacy, permissionsFor, can };
