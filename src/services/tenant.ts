import { doc, getDoc, where, getDocs, collection, query } from 'firebase/firestore';
import { db } from './firebase';
import type { Tenant } from '../types';
import { storeRoute, validTenantSlug } from '../utils/storePaths';

export const getAllActiveTenants = async (): Promise<Tenant[]> => {
  try {
    const q = query(collection(db, 'tenants'), where('isActive', '==', true));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(docSnap => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        name: data.name,
        subdomain: data.subdomain,
        logoUrl: data.logoUrl,
        primaryColor: data.primaryColor,
        whatsappNumber: data.whatsappNumber,
        contactEmail: data.contactEmail,
        secondaryColor: data.secondaryColor,
        isActive: data.isActive,
        createdAt: data.createdAt?.toDate?.() || data.createdAt
      };
    });
  } catch (error) {
    console.error('Error fetching active tenants:', error);
    return [];
  }
};

export const getFeaturedTenants = async (): Promise<Tenant[]> => {
  try {
    const q = query(collection(db, 'tenants'), where('isFeatured', '==', true));
    const snapshot = await getDocs(q);
    return snapshot.docs.map(docSnap => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        name: data.name,
        subdomain: data.subdomain,
        logoUrl: data.logoUrl,
        primaryColor: data.primaryColor,
        whatsappNumber: data.whatsappNumber,
        contactEmail: data.contactEmail,
        secondaryColor: data.secondaryColor,
        isActive: data.isActive,
        isFeatured: data.isFeatured,
        createdAt: data.createdAt?.toDate?.() || data.createdAt
      };
    });
  } catch (error) {
    console.error('Error fetching featured tenants:', error);
    return [];
  }
};

export const getTenantById = async (tenantId: string): Promise<Tenant | null> => {
  if (!tenantId) return null;
  
  // SDK failures must reject: null means confirmed absence, never a failed read.
  const tenantDoc = await getDoc(doc(db, 'tenants', tenantId));
  if (tenantDoc.exists()) {
    const data = tenantDoc.data();
    return {
      id: tenantDoc.id,
      name: data.name,
      subdomain: data.subdomain,
      logoUrl: data.logoUrl,
      primaryColor: data.primaryColor,
      whatsappNumber: data.whatsappNumber,
      contactEmail: data.contactEmail,
      secondaryColor: data.secondaryColor,
      isActive: data.isActive,
      createdAt: data.createdAt?.toDate?.() || data.createdAt
    };
  }
  // A cache-only miss cannot establish that the public store does not exist.
  if (tenantDoc.metadata?.fromCache) throw new Error('Tenant existence unavailable');
  return null;
};

export const getTenantBySubdomain = async (subdomain: string): Promise<Tenant | null> => {
  if (!subdomain) return null;
  
  try {
    const q = query(collection(db, 'tenants'), where('subdomain', '==', subdomain));
    const snapshot = await getDocs(q);
    
    if (!snapshot.empty) {
      const docSnap = snapshot.docs[0];
      const data = docSnap.data();
      return {
        id: docSnap.id,
        name: data.name,
        subdomain: data.subdomain,
        logoUrl: data.logoUrl,
        primaryColor: data.primaryColor,
        whatsappNumber: data.whatsappNumber,
        contactEmail: data.contactEmail,
        secondaryColor: data.secondaryColor,
        isActive: data.isActive,
        createdAt: data.createdAt?.toDate?.() || data.createdAt
      };
    }
    return null;
  } catch (error) {
    console.error('Error fetching tenant by subdomain:', error);
    return null;
  }
};

// Función PURA: sólo lee URL/hostname. Sin side effects en storage
// (el sessionStorage ejstore_tenant_id se escribía pero NUNCA se leía en
// ningún lado — src/, cypress/, e2e/, functions/, api/ — y generaba confusión
// sobre un "tenant persistido" que en realidad no existía).
export const detectTenantFromUrl = (): string | null => {
  return resolveTenantUrl(window.location.pathname, window.location.search, window.location.hostname);
};

export const resolveTenantUrl = (pathname: string, search: string, hostname: string): string | null => {
  const route = storeRoute(pathname);
  if (route) return route.slug;
  // 1. Parámetros de URL (prioridad máxima)
  const urlParams = new URLSearchParams(search);
  const tenantFromV = urlParams.get('v');
  const tenantFromQuery = urlParams.get('tenant');
  if (tenantFromV) {
    return validTenantSlug(tenantFromV) ? tenantFromV : null;
  }
  if (tenantFromQuery) {
    return validTenantSlug(tenantFromQuery) ? tenantFromQuery : null;
  }

  // 2. Subdominio (ej: mitienda.ejstreaming.shop)
  return tenantSubdomainFromHostname(hostname);
};

// Función PURA extraída para poder testear la detección sin mockear
// window.location (es [Unforgeable] en jsdom: no se puede redefinir).
// Exclusiones: 'www' (dominio canónico), 'ejstore-web' (hosting default) y
// 'admin' (panel admin — SIEMPRE en su propio origin admin.ejstreaming.shop;
// sin esta exclusión, admin.ejstreaming.shop se trataría como tenant slug
// 'admin' y se intentaría cargar una tienda inexistente).
export const tenantSubdomainFromHostname = (hostname: string): string | null => {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return null;
  const parts = hostname.split('.');
  // Solo detectar subdominio si hay 3+ partes (mitienda.ejstreaming.shop)
  // NO cuando es dominio principal (ejstreaming.shop → 2 partes)
  if (
    parts.length >= 3 &&
    parts[0] !== 'www' &&
    parts[0] !== 'ejstore-web' &&
    parts[0] !== 'admin'
  ) {
    return parts[0];
  }
  return null;
};
