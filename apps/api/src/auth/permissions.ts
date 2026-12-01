import { BadRequestException, ForbiddenException, SetMetadata } from '@nestjs/common';

export const PUBLIC_ROUTE_KEY = Symbol('PUBLIC_ROUTE_KEY');
export const PERMISSION_KEY = Symbol('PERMISSION_KEY');

export const PublicRoute = () => SetMetadata(PUBLIC_ROUTE_KEY, true);
export const RequirePermission = (permission: string) => SetMetadata(PERMISSION_KEY, permission);

export const PERMISSIONS = Object.freeze({
  FOUNDATION_RECORDS_READ: 'foundation:synthetic_records:read',
  AUDIT_EVENTS_READ: 'audit:events:read',
} as const);

export const AUDIT_ACTIONS = Object.freeze([
  'auth.login_succeeded',
  'auth.logout',
  'auth.session_rejected',
  'foundation.records.read',
  'foundation.records.denied',
] as const);

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const registeredPermissions = new Set<string>(Object.values(PERMISSIONS));

export const REGISTERED_PERMISSIONS: readonly PermissionCode[] = Object.freeze(
  Object.values(PERMISSIONS) as PermissionCode[],
);

export const ROLE_PERMISSIONS: Readonly<Record<string, readonly PermissionCode[]>> = Object.freeze({
  BRANCH_VIEWER: Object.freeze([PERMISSIONS.FOUNDATION_RECORDS_READ]),
  HO_REVIEWER: Object.freeze([PERMISSIONS.FOUNDATION_RECORDS_READ]),
  AUDIT_REVIEWER: Object.freeze([PERMISSIONS.AUDIT_EVENTS_READ]),
  SESSION_ONLY: Object.freeze([]),
});

export interface AssignmentRow {
  role_code: string;
  scope_mode: string;
  unit_id: string;
  unit_code: string;
  unit_type: string;
}

export interface ScopeUnit {
  unit_id: string;
  unit_code: string;
}

export type AccessDecision =
  | { allowed: true; permission: PermissionCode; units: ScopeUnit[]; allUnits: boolean }
  | {
    allowed: false;
    reason: 'unregistered_permission' | 'no_assignment' | 'missing_permission' | 'empty_scope';
  };

export function isValidAssignmentScope(row: AssignmentRow): boolean {
  return row.scope_mode === 'ASSIGNED_UNIT' || (row.scope_mode === 'ALL_UNITS' && row.unit_type === 'HEAD_OFFICE');
}

export function evaluatePermissionScope(
  assignments: readonly AssignmentRow[],
  activeUnits: readonly ScopeUnit[],
  requiredPermission: string | undefined,
): AccessDecision {
  if (!requiredPermission || !registeredPermissions.has(requiredPermission)) {
    return { allowed: false, reason: 'unregistered_permission' };
  }
  const validAssignments = assignments.filter(isValidAssignmentScope);
  if (validAssignments.length === 0) {
    return { allowed: false, reason: 'no_assignment' };
  }
  const permittedAssignments = validAssignments.filter((row) =>
    ROLE_PERMISSIONS[row.role_code]?.includes(requiredPermission as PermissionCode),
  );
  if (permittedAssignments.length === 0) {
    return { allowed: false, reason: 'missing_permission' };
  }
  if (permittedAssignments.some((row) => row.scope_mode === 'ALL_UNITS')) {
    if (activeUnits.length === 0) return { allowed: false, reason: 'empty_scope' };
    return { allowed: true, permission: requiredPermission as PermissionCode, units: [...activeUnits], allUnits: true };
  }
  const seen = new Set<string>();
  const units = permittedAssignments
    .filter((row) => !seen.has(row.unit_id) && seen.add(row.unit_id))
    .map(({ unit_id, unit_code }) => ({ unit_id, unit_code }));
  if (units.length === 0) return { allowed: false, reason: 'empty_scope' };
  return { allowed: true, permission: requiredPermission as PermissionCode, units, allUnits: false };
}

export function narrowScopeUnits(allowedUnits: readonly ScopeUnit[], unitCode: unknown): ScopeUnit[] {
  if (unitCode !== undefined && (typeof unitCode !== 'string' || !/^[A-Z0-9_-]{2,32}$/.test(unitCode))) {
    throw new BadRequestException('Invalid unitCode filter');
  }
  const selected = unitCode === undefined
    ? [...allowedUnits]
    : allowedUnits.filter((unit) => unit.unit_code === unitCode);
  if (selected.length === 0) throw new ForbiddenException();
  return selected;
}

export function assertRecordUnitScope(allowedUnits: readonly ScopeUnit[], recordUnitId: string): void {
  if (!allowedUnits.some((unit) => unit.unit_id === recordUnitId)) {
    throw new ForbiddenException();
  }
}

export function resolveCapabilities(
  assignments: readonly AssignmentRow[],
  activeUnits: readonly ScopeUnit[],
): PermissionCode[] {
  return REGISTERED_PERMISSIONS.filter((permission) =>
    evaluatePermissionScope(assignments, activeUnits, permission).allowed,
  );
}
