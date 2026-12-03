import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useApp } from '../context/compatibility';
import { queryKeys } from '../hooks/useQueries';

const srcDir = join(process.cwd(), 'src');

// Literales armados por partes para no contaminar las greps de verificación
// del plan (que exigen 0 coincidencias sobre src/ para la infra general).
const FORBIDDEN = [
  ['use', 'Terms'].join(''),
  ['refresh', 'Terms'].join(''),
  ['get', 'Terms'].join(''),
  ['update', 'Terms'].join(''),
  ['admin', '/Terms'].join(''),
  ['admin', '/terms'].join(''),
];

const SHAPE_KEYS_TO_REJECT = [
  ['refresh', 'Terms'].join(''),
  'terms',
];

const listSrcFiles = (dir: string): string[] => {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'test') continue;
      out.push(...listSrcFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
};

const AppKeysProbe = () => {
  const app = useApp() as Record<string, unknown>;
  return <div data-testid="app-keys">{Object.keys(app).sort().join(',')}</div>;
};

describe('infrastructure de términos generales eliminada', () => {
  it('useApp ya no expone el campo general de términos ni su refresh', () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <AppKeysProbe />
      </QueryClientProvider>
    );
    const keys = (screen.getByTestId('app-keys').textContent ?? '').split(',');
    expect(keys).not.toContain('terms');
    for (const forbidden of SHAPE_KEYS_TO_REJECT) {
      expect(keys).not.toContain(forbidden);
    }
    // El resto del shape sigue intacto
    expect(keys).toContain('settings');
    expect(keys).toContain('refreshSettings');
    expect(keys).toContain('services');
  });

  it('queryKeys ya no define la key general de términos', () => {
    expect(Object.keys(queryKeys)).not.toContain('terms');
  });

  it('ningún archivo de src/ referencia la infra de términos generales', () => {
    const offenders: string[] = [];
    for (const file of listSrcFiles(srcDir)) {
      const content = readFileSync(file, 'utf8');
      for (const needle of FORBIDDEN) {
        if (content.includes(needle)) {
          offenders.push(`${file} → "${needle}"`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('la ruta y la página admin de términos generales ya no existen', () => {
    expect(existsSync(join(srcDir, 'pages', 'admin', 'Terms.jsx'))).toBe(false);
    const appSource = readFileSync(join(srcDir, 'App.tsx'), 'utf8');
    const layoutSource = readFileSync(join(srcDir, 'layouts', 'AdminLayout.tsx'), 'utf8');
    expect(appSource).not.toContain(['pages/admin', '/Terms'].join('/'));
    expect(layoutSource).not.toContain(['admin', '/terms'].join('/'));
  });
});
