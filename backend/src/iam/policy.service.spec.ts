import { resolvePolicy } from './policy.service';

describe('resolvePolicy', () => {
  it('denies when user or module is inactive even with ALLOW rule', () => {
    const inactiveUser = resolvePolicy({
      userActive: false,
      moduleActive: true,
      customRule: {
        effect: 'ALLOW',
        access_level: 'admin',
        reason: 'override',
        expires_at: null,
      },
      roleAccessLevels: ['admin'],
    });
    expect(inactiveUser.allowed).toBe(false);
    expect(inactiveUser.source).toBe('INACTIVE');

    const inactiveModule = resolvePolicy({
      userActive: true,
      moduleActive: false,
      customRule: null,
      roleAccessLevels: ['read'],
    });
    expect(inactiveModule.allowed).toBe(false);
    expect(inactiveModule.source).toBe('INACTIVE');
  });

  it('explicit DENY overrides RBAC permissions', () => {
    const decision = resolvePolicy({
      userActive: true,
      moduleActive: true,
      customRule: {
        effect: 'DENY',
        access_level: 'read',
        reason: 'Suspended from billing',
        expires_at: null,
      },
      roleAccessLevels: ['admin'],
    });
    expect(decision).toEqual({
      allowed: false,
      accessLevel: null,
      source: 'CUSTOM_DENY',
      reason: 'Suspended from billing',
    });
  });

  it('explicit ALLOW grants access when RBAC has no permission', () => {
    const decision = resolvePolicy({
      userActive: true,
      moduleActive: true,
      customRule: {
        effect: 'ALLOW',
        access_level: 'write',
        reason: 'Temporary billing access',
        expires_at: new Date(Date.now() + 60_000),
      },
      roleAccessLevels: [],
    });
    expect(decision).toEqual({
      allowed: true,
      accessLevel: 'write',
      source: 'CUSTOM_ALLOW',
      reason: 'Temporary billing access',
    });
  });

  it('ignores expired custom rule and falls back to RBAC', () => {
    const decision = resolvePolicy({
      userActive: true,
      moduleActive: true,
      customRule: {
        effect: 'DENY',
        access_level: 'read',
        reason: 'Old block',
        expires_at: new Date(Date.now() - 60_000),
      },
      roleAccessLevels: ['read', 'write'],
    });
    expect(decision).toEqual({
      allowed: true,
      accessLevel: 'write',
      source: 'RBAC',
      reason: 'Granted via role permission',
    });
  });

  it('denies by default when neither rule nor RBAC grants access', () => {
    const decision = resolvePolicy({
      userActive: true,
      moduleActive: true,
      customRule: null,
      roleAccessLevels: [],
    });
    expect(decision.allowed).toBe(false);
    expect(decision.source).toBe('NO_PERMISSION');
  });
});
