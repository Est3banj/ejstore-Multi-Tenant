import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useApp } from '../context/AppContext';
import { useAuthStore } from '../store/authStore';
import { CATEGORIES } from '../utils/constants';
import ServiceCard from '../components/ServiceCard';
import BannerSlider from '../components/BannerSlider';
import Roulette from '../components/Roulette';
import { getAvailableServiceStock } from '../services/marketplace';
import { customCallable } from '../services/apiClient';
import { SIGNUP_BONUS } from '../services/auth';
import { withTenantParam } from '../utils/tenantUrl';
import {
  motion,
  useReducedMotion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion';
import { ArrowRight, Gem } from 'lucide-react';

// Social proof: ocultar controles humillantes (<10) — umbral fijo del brief.
const SOCIAL_PROOF_MIN = 10;

// Curva de entrada fuerte (ease-out), cubic-bezier(0.23, 1, 0.32, 1).
// Exportada como contrato del design system de motion (la assert HomeCta).
// eslint-disable-next-line react-refresh/only-export-components
export const EASE_OUT = [0.23, 1, 0.32, 1];
const CARD_DURATION = 0.4; // 400ms
const CHILD_DURATION = 0.38; // 380ms (rango 350–400)
const STAGGER = 0.06; // 60ms entre hijos
// Slots de stagger: badge 0 · H1 60 · sub 120 · trust 180 · steps 240 (+60 c/u) · stats 300 · CTAs 360
const CHILD_DELAY = {
  h1: STAGGER,
  sub: STAGGER * 2,
  trust: STAGGER * 3,
  steps: STAGGER * 4,
  stats: STAGGER * 5,
  ctas: STAGGER * 6,
};
const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';

const Home = () => {
  const { services, settings, tenant } = useApp();
  const { customer } = useAuthStore();
  const navigate = useNavigate();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [stockMap, setStockMap] = useState({});
  const primaryColor = settings?.primaryColor || '#E50914';
  const showRegisterCta = !customer;

  // Stats públicos: una sola query, sólo mientras viva la sección de registro.
  const { data: publicStats } = useQuery({
    queryKey: ['publicStats'],
    queryFn: async () => {
      const res = await customCallable('getPublicStats', {});
      return res.data;
    },
    enabled: showRegisterCta,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
  const rechargesThisMonth = publicStats?.rechargesThisMonth;
  const showSocialProof =
    typeof rechargesThisMonth === 'number' && rechargesThisMonth >= SOCIAL_PROOF_MIN;

  // Cargar stock de servicios visibles (los diamantes no tienen inventario de cuentas: sin query)
  useEffect(() => {
    let active = true;
    setStockMap({});
    const loadStocks = async () => {
      const map = {};
      const subscriptionServices = services.filter((svc) => svc.serviceType !== 'diamond');
      const batch = subscriptionServices.map(async (svc) => {
        try {
          const stock = await getAvailableServiceStock(svc.id, tenant?.id);
          map[svc.id] = stock;
        } catch { map[svc.id] = undefined; }
      });
      await Promise.all(batch);
      if (active) setStockMap(map);
    };
    if (services.length > 0 && tenant?.id) loadStocks();
    return () => { active = false; };
  }, [services, tenant?.id]);

  // Filtrar servicios populares
  const popularServices = services.filter((service) => service.isPopular === true);

  const filteredServices =
    selectedCategory === 'all'
      ? services
      : services.filter((service) => service.category === selectedCategory);

  const openRegister = () =>
    window.dispatchEvent(new CustomEvent('openAuthModal', { detail: 'register' }));

  // Secundario: filtrar diamantes + hash de servicios con ?v= del tenant (withTenantParam).
  const goToDiamantes = () => {
    setSelectedCategory('diamantes');
    navigate(withTenantParam('/#servicios'));
  };

  const primaryBtnStyle = {
    background: settings?.primaryColor
      ? `linear-gradient(135deg, ${primaryColor}, ${primaryColor}dd)`
      : 'linear-gradient(135deg, #E50914, #E50914dd)',
    boxShadow: `0 4px 15px -3px ${primaryColor}80`,
  };

  // ─── Motion de la sección CTA (delight budget: explicación + deleite) ───
  const cardRef = useRef(null);
  const reduced = useReducedMotion();

  // Glow radial que sigue al puntero: sólo transform (translate), spring-smoothed.
  const glowX = useMotionValue(0);
  const glowY = useMotionValue(0);
  const springX = useSpring(glowX, { stiffness: 120, damping: 22, mass: 0.5 });
  const springY = useSpring(glowY, { stiffness: 120, damping: 22, mass: 0.5 });
  const glowTransform = useTransform(
    [springX, springY],
    ([x, y]) => `translate(-50%, -50%) translate(${x}px, ${y}px)`
  );

  // Listener sólo en puntero fino (hover:hover + pointer:fine) y sin reduced-motion.
  // Touch / reduced: sin listener, glow estático centrado.
  useEffect(() => {
    if (reduced) return undefined;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    if (!window.matchMedia(FINE_POINTER_QUERY).matches) return undefined;
    const card = cardRef.current;
    if (!card) return undefined;
    const trackPointer = (event) => {
      const rect = card.getBoundingClientRect();
      glowX.set(event.clientX - rect.left - rect.width / 2);
      glowY.set(event.clientY - rect.top - rect.height / 2);
    };
    card.addEventListener('pointermove', trackPointer);
    return () => card.removeEventListener('pointermove', trackPointer);
  }, [reduced, glowX, glowY]);

  // Entrada de hijos: opacity + translateY(16px→0), once, stagger 60ms.
  // Reduced motion: opacity-only, sin delays.
  const rise = (delay) =>
    reduced
      ? {
          initial: { opacity: 0 },
          whileInView: { opacity: 1 },
          viewport: { once: true },
          transition: { duration: 0.3, ease: EASE_OUT },
        }
      : {
          initial: { opacity: 0, transform: 'translateY(16px)' },
          whileInView: { opacity: 1, transform: 'translateY(0px)' },
          viewport: { once: true },
          transition: { duration: CHILD_DURATION, delay, ease: EASE_OUT },
        };

  // Badge: entrance one-shot con spring de deleite (sin loops).
  const badgeEntrance = reduced
    ? {
        initial: { opacity: 0 },
        whileInView: { opacity: 1 },
        viewport: { once: true },
        transition: { duration: 0.3, ease: EASE_OUT },
      }
    : {
        initial: { opacity: 0, transform: 'translateY(16px)' },
        whileInView: { opacity: 1, transform: 'translateY(0px)' },
        viewport: { once: true },
        transition: { type: 'spring', duration: 0.5, bounce: 0.2 },
      };

  return (
    <div className="min-h-screen">
      {/* Ruleta flotante (botón discreto) */}
      <Roulette />

      {/* Banner Slider */}
      <section className="container mx-auto px-4 py-8">
        <BannerSlider />
      </section>

      {/* CTA Registro — Option C: copy honesto, 3 pasos, CTA doble, stats reales */}
      {showRegisterCta && (
        <section
          className="container mx-auto px-4 py-8"
          data-testid="register-cta-section"
        >
          <motion.div
            ref={cardRef}
            initial={reduced ? { opacity: 0 } : { opacity: 0, transform: 'translateY(16px)' }}
            whileInView={reduced ? { opacity: 1 } : { opacity: 1, transform: 'translateY(0px)' }}
            viewport={{ once: true }}
            transition={{ duration: reduced ? 0.3 : CARD_DURATION, ease: EASE_OUT }}
            data-testid="register-cta-card"
            className="rounded-2xl p-6 sm:p-8 md:p-12 text-center relative overflow-hidden border border-white/10"
            style={{
              // Base oscura (AA white text) + acento primaryColor — patrón
              // dark-base + primary accent del repo; no se pinta texto sobre
              // primaryColor crudo (puede ser claro). Anillo de marca más
              // marcado (inset ring) para el borde de la card.
              background:
                'linear-gradient(135deg, #0A0A0A 0%, #1A1A1A 55%, #111827 100%)',
              boxShadow: `0 25px 50px -12px ${primaryColor}40, inset 0 0 0 1px ${primaryColor}55`,
            }}
          >
            {/* Glow radial que sigue al puntero (sólo transform, spring).
                En touch / reduced-motion queda estático y centrado. */}
            <motion.div
              data-testid="register-cta-glow"
              aria-hidden="true"
              className="absolute left-1/2 top-1/2 w-[420px] h-[420px] rounded-full pointer-events-none [will-change:transform]"
              style={{
                transform: glowTransform,
                opacity: 0.28,
                background: `radial-gradient(circle, ${primaryColor}b3 0%, ${primaryColor}00 68%)`,
              }}
            />

            <div className="relative z-10 max-w-2xl mx-auto">
              <motion.span
                data-testid="register-cta-badge"
                className="inline-block bg-emerald-500 text-white px-3 py-1 rounded-full text-sm font-bold mb-4"
                {...badgeEntrance}
              >
                Diamantes Free Fire
              </motion.span>

              <motion.h1
                data-testid="register-cta-title"
                className="text-3xl md:text-4xl font-bold text-white mb-3"
                {...rise(CHILD_DELAY.h1)}
              >
                Comprá al instante
              </motion.h1>

              <motion.p
                data-testid="register-cta-sub"
                className="text-white/80 text-base md:text-lg mb-3 max-w-xl mx-auto"
                {...rise(CHILD_DELAY.sub)}
              >
                Creá tu cuenta, recargá saldo desde cualquier banco con llaves
                Bre-B y comprá en segundos.
              </motion.p>

              <motion.p
                data-testid="register-cta-bonus"
                className="text-emerald-400 text-sm mb-4"
                {...rise(CHILD_DELAY.sub)}
              >
                Bonificación de ${SIGNUP_BONUS.toLocaleString('es-AR')} al
                registrarte.
              </motion.p>

              <motion.p
                data-testid="register-cta-trust"
                className="text-white/60 text-sm mb-6"
                {...rise(CHILD_DELAY.trust)}
              >
                Registro con Google · Sin tarjeta de crédito
              </motion.p>

              {/* 3 pasos — stack en 375 (flex-col), fila en sm+.
                  Cada paso revela con stagger propio (círculo numerado, sin loops). */}
              <div
                data-testid="register-cta-steps"
                className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 mb-7 text-sm md:text-base text-white/90"
              >
                <motion.span
                  data-testid="register-cta-step-1"
                  className="font-semibold inline-flex items-center"
                  {...rise(CHILD_DELAY.steps)}
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center justify-center w-6 h-6 mr-0.5 rounded-full border border-white/30 bg-white/10 text-xs md:text-sm shrink-0"
                  >
                    1
                  </span>
                  . Crear cuenta
                </motion.span>
                <motion.span
                  aria-hidden="true"
                  className="text-white/40"
                  {...rise(CHILD_DELAY.steps + STAGGER / 2)}
                >
                  <span className="inline-block w-6 h-px bg-white/30 align-middle" />
                </motion.span>
                <motion.span
                  data-testid="register-cta-step-2"
                  className="font-semibold text-center inline-flex items-center"
                  {...rise(CHILD_DELAY.steps + STAGGER)}
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center justify-center w-6 h-6 mr-0.5 rounded-full border border-white/30 bg-white/10 text-xs md:text-sm shrink-0"
                  >
                    2
                  </span>
                  . Recargar saldo
                </motion.span>
                <motion.span
                  aria-hidden="true"
                  className="text-white/40"
                  {...rise(CHILD_DELAY.steps + STAGGER * 1.5)}
                >
                  <span className="inline-block w-6 h-px bg-white/30 align-middle" />
                </motion.span>
                <motion.span
                  data-testid="register-cta-step-3"
                  className="font-semibold inline-flex items-center"
                  {...rise(CHILD_DELAY.steps + STAGGER * 2)}
                >
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center justify-center w-6 h-6 mr-0.5 rounded-full border border-white/30 bg-white/10 text-xs md:text-sm shrink-0"
                  >
                    3
                  </span>
                  . Comprar
                </motion.span>
              </div>

              {showSocialProof && (
                <motion.p
                  data-testid="register-cta-stats"
                  className="text-amber-300 text-sm font-semibold mb-5"
                  {...rise(CHILD_DELAY.stats)}
                >
                  {rechargesThisMonth} recargas este mes
                </motion.p>
              )}

              <motion.div
                className="flex flex-col sm:flex-row items-center justify-center gap-4"
                {...rise(CHILD_DELAY.ctas)}
              >
                <button
                  data-testid="register-cta-primary"
                  onClick={openRegister}
                  className="inline-flex items-center gap-2 px-8 py-4 text-white font-bold rounded-xl text-lg shadow-xl transform transition-[transform] duration-150 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] active:[transition-duration:120ms] [@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.02] [@media(hover:hover)_and_(pointer:fine)]:hover:active:scale-[0.98]"
                  style={primaryBtnStyle}
                >
                  Crear cuenta
                  <ArrowRight size={20} />
                </button>
                <button
                  data-testid="register-cta-secondary"
                  onClick={goToDiamantes}
                  className="inline-flex items-center gap-2 px-4 py-3 text-white/90 hover:text-white font-semibold text-base underline-offset-4 hover:underline transform transition-[color,text-decoration-color,transform] duration-150 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] active:[transition-duration:120ms] [@media(hover:hover)_and_(pointer:fine)]:hover:scale-[1.02] [@media(hover:hover)_and_(pointer:fine)]:hover:active:scale-[0.98]"
                >
                  <Gem size={18} />
                  Ver diamantes
                </button>
              </motion.div>
            </div>
          </motion.div>
        </section>
      )}


      {/* Servicios Populares */}
      {popularServices.length > 0 && (
        <section id="populares" className="container mx-auto px-4 py-12">
          <motion.h2
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-4xl font-bold text-center mb-8 gradient-text"
          >
            Servicios Populares
          </motion.h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {popularServices.map((service, index) => (
                  <ServiceCard key={service.id} service={service} index={index} stock={stockMap[service.id]} />
                ))}
          </div>
        </section>
      )}

      {/* Categorías */}
      <section id="categorias" className="container mx-auto px-4 py-12">
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl font-bold text-center mb-8 gradient-text"
        >
          Categorías
        </motion.h2>
        <div className="flex flex-wrap justify-center gap-4 mb-12">
          <button
            onClick={() => setSelectedCategory('all')}
            className="px-6 py-3 rounded-lg font-semibold transition-all glass"
            style={{
              backgroundColor: selectedCategory === 'all' ? primaryColor : undefined,
              boxShadow: selectedCategory === 'all' ? `0 10px 25px -5px ${primaryColor}80` : undefined
            }}
          >
            Todos
          </button>
          {CATEGORIES.map((category) => (
            <button
              key={category.id}
              onClick={() => setSelectedCategory(category.id)}
              className="px-6 py-3 rounded-lg font-semibold transition-all flex items-center gap-2 glass"
              style={{
                backgroundColor: selectedCategory === category.id ? primaryColor : undefined,
                boxShadow: selectedCategory === category.id ? `0 10px 25px -5px ${primaryColor}80` : undefined
              }}
            >
              {category.icon && <category.icon className="w-5 h-5" />}
              {category.name}
            </button>
          ))}
        </div>
      </section>

      {/* Servicios */}
      <section id="servicios" className="container mx-auto px-4 py-12">
        <motion.h2
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl font-bold text-center mb-12 gradient-text"
        >
          Nuestros Servicios
        </motion.h2>

        {filteredServices.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-white/70 text-xl">No hay servicios disponibles en esta categoría.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredServices.map((service, index) => (
                <ServiceCard key={service.id} service={service} index={index} stock={stockMap[service.id]} />
              ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default Home;
