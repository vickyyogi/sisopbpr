import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../dist/app.js';
import { PermissionGuard } from '../dist/auth/auth.controller.js';
import {
  assertRecordUnitScope, evaluatePermissionScope, narrowScopeUnits, PERMISSIONS,
} from '../dist/auth/permissions.js';

test('liveness stays available while IAM is disabled', async (context) => {
  const app = await createApp({});
  context.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();

  const health = await fetch(url + '/api/v1/health');
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('x-powered-by'), null);
  assert.deepEqual(await health.json(), { status: 'ok' });

  const session = await fetch(url + '/api/v1/auth/session');
  assert.equal(session.status, 503);
  assert.equal(session.headers.get('cache-control'), 'no-store');
  await session.body?.cancel();

  const records = await fetch(url + '/api/v1/foundation/records');
  assert.equal(records.status, 503);
  assert.equal(records.headers.get('cache-control'), 'no-store');
  await records.body?.cancel();

  const auditEvents = await fetch(url + '/api/v1/audit/events');
  assert.equal(auditEvents.status, 503);
  assert.equal(auditEvents.headers.get('cache-control'), 'no-store');
  await auditEvents.body?.cancel();

  const correlated = await fetch(url + '/api/v1/foundation/records', {
    headers: { 'x-correlation-id': 'trace-12345678' },
  });
  assert.equal(correlated.headers.get('x-correlation-id'), 'trace-12345678');
  await correlated.body?.cancel();

  const missing = await fetch(url + '/api/v1/customers');
  assert.equal(missing.status, 404);
  await missing.body?.cancel();
});

test('permission registry enforces default deny and separates permission from branch scope', async () => {
  const activeUnits = [
    { unit_id: 'unit-bdg', unit_code: 'BR-BDG' },
    { unit_id: 'unit-sby', unit_code: 'BR-SBY' },
    { unit_id: 'unit-ho', unit_code: 'HO-PST' },
  ];
  const bdgViewer = {
    role_code: 'BRANCH_VIEWER',
    scope_mode: 'ASSIGNED_UNIT',
    unit_id: 'unit-bdg',
    unit_code: 'BR-BDG',
    unit_type: 'BRANCH',
  };
  const sbyAudit = {
    role_code: 'AUDIT_REVIEWER',
    scope_mode: 'ASSIGNED_UNIT',
    unit_id: 'unit-sby',
    unit_code: 'BR-SBY',
    unit_type: 'BRANCH',
  };
  const invalidBranchAll = {
    role_code: 'HO_REVIEWER',
    scope_mode: 'ALL_UNITS',
    unit_id: 'unit-sby',
    unit_code: 'BR-SBY',
    unit_type: 'BRANCH',
  };
  const hoAll = {
    role_code: 'HO_REVIEWER',
    scope_mode: 'ALL_UNITS',
    unit_id: 'unit-ho',
    unit_code: 'HO-PST',
    unit_type: 'HEAD_OFFICE',
  };

  // Default deny for missing or unregistered permission codes
  assert.deepEqual(evaluatePermissionScope([hoAll], activeUnits, undefined), {
    allowed: false,
    reason: 'unregistered_permission',
  });
  assert.deepEqual(evaluatePermissionScope([hoAll], activeUnits, 'unknown:permission:read'), {
    allowed: false,
    reason: 'unregistered_permission',
  });

  // Missing or invalid assignments
  assert.deepEqual(evaluatePermissionScope([], activeUnits, PERMISSIONS.FOUNDATION_RECORDS_READ), {
    allowed: false,
    reason: 'no_assignment',
  });
  assert.deepEqual(evaluatePermissionScope([invalidBranchAll], activeUnits, PERMISSIONS.FOUNDATION_RECORDS_READ), {
    allowed: false,
    reason: 'no_assignment',
  });

  // Valid assignment but lacking requested permission (IAM-AC-04)
  assert.deepEqual(evaluatePermissionScope([sbyAudit], activeUnits, PERMISSIONS.FOUNDATION_RECORDS_READ), {
    allowed: false,
    reason: 'missing_permission',
  });

  // Dual-assignment isolation per permission
  const recordsDecision = evaluatePermissionScope(
    [bdgViewer, sbyAudit],
    activeUnits,
    PERMISSIONS.FOUNDATION_RECORDS_READ,
  );
  assert.deepEqual(recordsDecision, {
    allowed: true,
    permission: PERMISSIONS.FOUNDATION_RECORDS_READ,
    units: [{ unit_id: 'unit-bdg', unit_code: 'BR-BDG' }],
    allUnits: false,
  });
  const auditDecision = evaluatePermissionScope(
    [bdgViewer, sbyAudit],
    activeUnits,
    PERMISSIONS.AUDIT_EVENTS_READ,
  );
  assert.deepEqual(auditDecision, {
    allowed: true,
    permission: PERMISSIONS.AUDIT_EVENTS_READ,
    units: [{ unit_id: 'unit-sby', unit_code: 'BR-SBY' }],
    allUnits: false,
  });
  assert.deepEqual(evaluatePermissionScope([hoAll], activeUnits, PERMISSIONS.FOUNDATION_RECORDS_READ), {
    allowed: true,
    permission: PERMISSIONS.FOUNDATION_RECORDS_READ,
    units: activeUnits,
    allUnits: true,
  });

  // Separate unit scope narrowing and record unit checks
  assert.deepEqual(narrowScopeUnits(recordsDecision.units, undefined), [
    { unit_id: 'unit-bdg', unit_code: 'BR-BDG' },
  ]);
  assert.deepEqual(narrowScopeUnits(recordsDecision.units, 'BR-BDG'), [
    { unit_id: 'unit-bdg', unit_code: 'BR-BDG' },
  ]);
  assert.throws(() => narrowScopeUnits(recordsDecision.units, 'BR-SBY'), { status: 403 });
  assert.throws(() => narrowScopeUnits(recordsDecision.units, 'invalid code'), { status: 400 });
  assert.doesNotThrow(() => assertRecordUnitScope(recordsDecision.units, 'unit-bdg'));
  assert.throws(() => assertRecordUnitScope(recordsDecision.units, 'unit-sby'), { status: 403 });

  // Global PermissionGuard denies routes without @PublicRoute or @RequirePermission even when session is valid
  let authorizedWithPermission = 'not-called';
  const guard = new PermissionGuard({
    config: { local: true },
    async authorizeRequest(_handle, requiredPermission) {
      authorizedWithPermission = requiredPermission;
      const decision = evaluatePermissionScope([hoAll], activeUnits, requiredPermission);
      if (!decision.allowed) {
        const error = new Error('Forbidden');
        Object.assign(error, { status: 403 });
        throw error;
      }
      return { issuer: 'https://idp.test', subject: 'sub-1', permission: decision.permission, units: decision.units };
    },
  });
  class UnannotatedController {
    handler() {}
  }
  const fakeContext = {
    getHandler: () => UnannotatedController.prototype.handler,
    getClass: () => UnannotatedController,
    switchToHttp: () => ({
      getRequest: () => ({
        headers: { cookie: 'bpr_dev_session=' + 'A'.repeat(43) },
        get: () => undefined,
      }),
      getResponse: () => ({ set() {} }),
    }),
  };
  await assert.rejects(() => guard.canActivate(fakeContext), /Authentication unavailable|Forbidden/);
  assert.equal(authorizedWithPermission, undefined);
});
