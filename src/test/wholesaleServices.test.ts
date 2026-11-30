import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDocs } from 'firebase/firestore';
import { getServices, getWholesaleServices } from '../services/firestore';

const makeDoc = (id: string, data: Record<string, unknown>) => ({
  id,
  data: () => data,
});

const snapshot = {
  docs: [
    makeDoc('svc-diamond', {
      tenantId: 't1',
      name: 'Diamantes 100',
      description: 'Free Fire',
      price: 15000,
      category: 'diamantes',
      serviceType: 'diamond',
      active: true,
    }),
    makeDoc('svc-sub', {
      tenantId: 't1',
      name: 'Netflix Premium',
      description: 'Streaming',
      price: 25000,
      category: 'pantallas',
      serviceType: 'subscription',
      active: true,
    }),
    makeDoc('svc-legacy', {
      tenantId: 't1',
      name: 'Legacy sin tipo',
      description: 'Servicio viejo',
      price: 10000,
      category: 'pantallas',
      active: true,
    }),
  ],
};

describe('getWholesaleServices', () => {
  beforeEach(() => {
    vi.mocked(getDocs).mockResolvedValue(snapshot as never);
  });

  it('excludes diamond services from the wholesale catalog', async () => {
    const result = await getWholesaleServices('t1');
    const names = result.map((s) => s.name);
    expect(names).not.toContain('Diamantes 100');
    expect(names).toContain('Netflix Premium');
    expect(names).toContain('Legacy sin tipo');
    expect(result).toHaveLength(2);
  });

  it('keeps legacy services without serviceType (treated as subscription)', async () => {
    const result = await getWholesaleServices('t1');
    const legacy = result.find((s) => s.name === 'Legacy sin tipo');
    expect(legacy).toBeDefined();
    expect(legacy?.serviceType || 'subscription').toBe('subscription');
  });

  it('getServices (home catalog) still lists diamonds — untouched shared query', async () => {
    const result = await getServices('t1');
    const names = result.map((s) => s.name);
    expect(names).toContain('Diamantes 100');
    expect(result).toHaveLength(3);
  });
});
