import { Monitor, User, Music, Tv, Gift, Gem } from 'lucide-react';

export const CATEGORIES = [
  { id: 'pantallas', name: 'Pantallas', icon: Monitor },
  { id: 'cuentas', name: 'Cuentas', icon: User },
  { id: 'musica-video', name: 'Música y Video', icon: Music },
  { id: 'tv-deportes', name: 'TV / Deportes', icon: Tv },
  { id: 'combos', name: 'Combos', icon: Gift },
  { id: 'diamantes', name: 'Diamantes', icon: Gem }
];

export const PAYMENT_METHODS = [
  { id: 'nequi', name: 'Nequi', icon: '/nequi.png', logo: true },
  { id: 'llaves-bre-b', name: 'Llaves BRE-B', icon: '/breb.svg', logo: true }
];

export const PLANS = [
  { id: '1', name: '1 Mes', months: 1 },
  { id: '3', name: '3 Meses', months: 3 },
  { id: '6', name: '6 Meses', months: 6 },
  { id: '12', name: '12 Meses', months: 12 }
];

// Cierre de sesión por inactividad (customer + admin, un solo valor).
// 30 min es holgado para catálogo/compras; el panel admin podría bajarlo a
// 15 min si se quiere más restricción (es un solo número para cambiar).
export const INACTIVITY_LIMIT_MS = 30 * 60 * 1000;
