import { useState, useEffect, useMemo, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { getDiamondOrdersByTenant, processDiamondOrder } from '../../services/marketplace';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Check, X, XCircle, Loader, Search,
  Gem, Calendar, X as XIcon, Gamepad2, MessageSquare, CheckCircle,
} from 'lucide-react';
import type { DiamondOrder } from '../../types/marketplace';
import { diamondStatusLabel } from '../../types/marketplace';

type FilterTab = 'all' | 'pending' | 'completed' | 'rejected';

const formatDate = (d: Date | string) => {
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
};

const formatAmount = (n: number) => `$${n.toLocaleString()}`;

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-yellow-500/10 text-yellow-400 border-yellow-500/20',
  completed: 'bg-green-500/10 text-green-400 border-green-500/20',
  rejected: 'bg-red-500/10 text-red-400 border-red-500/20',
};

const DiamondOrders = () => {
  const { tenant, userTenantId } = useApp();
  const tenantId = tenant?.id || userTenantId;

  const [orders, setOrders] = useState<DiamondOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');

  const [rejectTarget, setRejectTarget] = useState<DiamondOrder | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejecting, setRejecting] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const data = await getDiamondOrdersByTenant(tenantId);
      data.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (b.status === 'pending' && a.status !== 'pending') return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      setOrders(data);
    } catch (error) {
      console.error('Error loading diamond orders:', error);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    if (tenantId) loadOrders();
  }, [tenantId, loadOrders]);

  const filtered = useMemo(() => {
    let list = orders;
    if (filterTab !== 'all') list = list.filter(o => o.status === filterTab);
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      list = list.filter(o =>
        o.serviceName?.toLowerCase().includes(q) ||
        o.customerEmail?.toLowerCase().includes(q) ||
        String(o.freeFireId).includes(q) ||
        o.id?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [orders, filterTab, search]);

  const counts = useMemo(() => ({
    all: orders.length,
    pending: orders.filter(o => o.status === 'pending').length,
    completed: orders.filter(o => o.status === 'completed').length,
    rejected: orders.filter(o => o.status === 'rejected').length,
  }), [orders]);

  const handleConfirm = async (o: DiamondOrder) => {
    if (!tenantId) return;
    setProcessing(o.id);
    try {
      await processDiamondOrder({ orderId: o.id, action: 'confirm' });
      await loadOrders();
    } catch (e) {
      alert('Error al confirmar: ' + ((e as Error).message || 'desconocido'));
    } finally {
      setProcessing(null);
    }
  };

  const handleReject = async () => {
    if (!rejectTarget || !tenantId) return;
    setRejecting(true);
    setProcessing(rejectTarget.id);
    try {
      await processDiamondOrder({
        orderId: rejectTarget.id,
        action: 'reject',
        reason: rejectReason.trim() || undefined,
      });
      setRejectTarget(null);
      await loadOrders();
    } catch (e) {
      alert('Error al rechazar: ' + ((e as Error).message || 'desconocido'));
    } finally {
      setRejecting(false);
      setProcessing(null);
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-6">

      {/* ── Header ─────────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Pedidos de Diamantes</h1>
          <p className="text-gray-400 text-sm mt-0.5">
            Confirmá o rechazá los pedidos de diamantes de tus clientes
          </p>
        </div>

        <div className="flex items-center gap-3 text-sm">
          <span className="text-yellow-400 font-medium">{counts.pending} pendiente{counts.pending !== 1 ? 's' : ''}</span>
          <span className="text-gray-600">|</span>
          <span className="text-green-400">{counts.completed} completado{counts.completed !== 1 ? 's' : ''}</span>
          <span className="text-gray-600">|</span>
          <span className="text-red-400">{counts.rejected} rechazado{counts.rejected !== 1 ? 's' : ''}</span>
        </div>
      </div>

      {/* ── Search + Filters ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por servicio, correo, ID de jugador o ID de pedido..."
            className="w-full bg-gray-800 border border-gray-700 rounded-xl py-2.5 pl-10 pr-10 text-white text-sm placeholder-gray-500 focus:outline-none focus:border-primary-500 transition-colors"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white">
              <XIcon size={16} />
            </button>
          )}
        </div>

        <div className="flex gap-1.5 bg-gray-800/50 rounded-xl p-1 border border-gray-700/50">
          {([
            { key: 'all' as FilterTab, label: 'Todos' },
            { key: 'pending' as FilterTab, label: 'Pendientes' },
            { key: 'completed' as FilterTab, label: 'Completados' },
            { key: 'rejected' as FilterTab, label: 'Rechazados' },
          ]).map(tab => (
            <button
              key={tab.key}
              onClick={() => setFilterTab(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                filterTab === tab.key
                  ? 'bg-primary-500 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {tab.label}
              <span className="ml-1.5 opacity-70">{counts[tab.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── List ───────────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center py-24">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-primary-500/30 border-t-primary-500 rounded-full animate-spin" />
            <p className="text-gray-400 text-sm">Cargando pedidos...</p>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-gray-800/50 rounded-2xl p-16 text-center border border-dashed border-gray-700">
          <div className="w-20 h-20 mx-auto mb-5 rounded-full bg-gray-700/40 flex items-center justify-center">
            {search ? <Search size={32} className="text-gray-500" /> : <Gem size={32} className="text-gray-500" />}
          </div>
          <p className="text-gray-400 text-lg font-medium">
            {search
              ? 'No se encontraron pedidos con ese criterio'
              : filterTab === 'all'
              ? 'No hay pedidos de diamantes'
              : `No hay pedidos ${filterTab === 'pending' ? 'pendientes' : filterTab === 'completed' ? 'completados' : 'rechazados'}`}
          </p>
          <p className="text-gray-500 text-sm mt-1.5">
            {search
              ? 'Probá con otro término de búsqueda'
              : 'Los pedidos aparecerán aquí cuando los clientes compren diamantes'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(order => (
            <motion.div
              key={order.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="group bg-gray-800/60 backdrop-blur-sm rounded-xl border border-gray-700/60 hover:border-gray-600 transition-all"
            >
              <div className="p-4 md:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {/* Left: info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary-500/20 to-primary-600/10 flex items-center justify-center shrink-0 border border-primary-500/20">
                        <Gem size={18} className="text-primary-400" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-white font-medium truncate">{order.serviceName}</p>
                        <div className="flex items-center gap-3 text-xs text-gray-500 mt-0.5">
                          <span className="flex items-center gap-1">
                            <Gamepad2 size={11} />
                            <span className="font-mono">{order.freeFireId}</span>
                          </span>
                          <span className="flex items-center gap-1 truncate">
                            {order.customerEmail}
                          </span>
                          <span className="flex items-center gap-1">
                            <Calendar size={11} />
                            {formatDate(order.createdAt)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: amount + actions */}
                  <div className="flex items-center gap-3 sm:gap-4 ml-12 sm:ml-0">
                    <div className="text-right">
                      <p className="text-xl font-bold text-yellow-400">{formatAmount(order.price)}</p>
                      <span className={`inline-block mt-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_BADGE[order.status] || ''}`}>
                        {diamondStatusLabel(order.status)}
                      </span>
                    </div>

                    {order.status === 'pending' && (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => { setRejectReason('ID de jugador inválido o pedido no entregable'); setRejectTarget(order); }}
                          disabled={!!processing}
                          className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 disabled:opacity-30 transition-all"
                          title="Rechazar"
                        >
                          <X size={16} />
                        </button>
                        <button
                          onClick={() => handleConfirm(order)}
                          disabled={!!processing}
                          className="p-2 rounded-lg bg-green-500/10 text-green-400 hover:bg-green-500/20 disabled:opacity-30 transition-all"
                          title="Confirmar"
                        >
                          {processing === order.id ? (
                            <Loader size={16} className="animate-spin" />
                          ) : (
                            <Check size={16} />
                          )}
                        </button>
                      </div>
                    )}

                    {order.status !== 'pending' && (
                      <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border ${
                        order.status === 'completed'
                          ? 'bg-green-500/10 text-green-400 border-green-500/20'
                          : 'bg-red-500/10 text-red-400 border-red-500/20'
                      }`}>
                        {order.status === 'completed' ? (
                          <><CheckCircle size={13} /><span>Completado</span></>
                        ) : (
                          <><XCircle size={13} /><span>Rechazado</span></>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {order.status === 'rejected' && order.rejectReason && (
                  <p className="text-red-400/80 text-xs mt-3 ml-12 flex items-center gap-1.5">
                    <MessageSquare size={12} />
                    Motivo: {order.rejectReason}
                  </p>
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* ── Reject Modal ───────────────────────────────────────────── */}
      <AnimatePresence>
        {rejectTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setRejectTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              className="bg-gray-800 rounded-2xl p-6 w-full max-w-md border border-gray-700 shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <h3 className="text-lg font-bold text-white mb-1">Rechazar pedido de diamantes</h3>
              <p className="text-gray-400 text-sm mb-5">
                {rejectTarget.serviceName} &mdash; {formatAmount(rejectTarget.price)} &middot; ID {rejectTarget.freeFireId}
              </p>

              <div className="mb-5">
                <label className="block text-sm text-gray-400 mb-2">Motivo del rechazo (opcional para el cliente)</label>
                <textarea
                  value={rejectReason}
                  onChange={e => setRejectReason(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-700 rounded-xl py-3 px-4 text-white text-sm placeholder-gray-500 focus:outline-none focus:border-red-500 resize-none transition-colors"
                  rows={3}
                  placeholder="Ej: ID de jugador inválido, pedido duplicado..."
                />
                <p className="text-gray-500 text-xs mt-2">
                  El saldo se devuelve automáticamente al cliente al rechazar.
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={() => setRejectTarget(null)}
                  className="flex-1 py-2.5 bg-gray-700 hover:bg-gray-600 text-white rounded-xl text-sm font-medium transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleReject}
                  disabled={rejecting}
                  className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white rounded-xl text-sm font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {rejecting ? (
                    <><Loader size={14} className="animate-spin" /> Rechazando...</>
                  ) : (
                    'Rechazar pedido'
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default DiamondOrders;
