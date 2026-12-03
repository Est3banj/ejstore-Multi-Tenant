import { motion } from 'framer-motion';
import { Gem, Calendar } from 'lucide-react';
import type { DiamondOrder, DiamondOrderStatus } from '../../types/marketplace';
import { diamondStatusLabel } from '../../types/marketplace';

const STATUS_STYLES: Record<DiamondOrderStatus, string> = {
  pending: 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30',
  completed: 'bg-green-500/20 text-green-400 border-green-500/30',
  rejected: 'bg-red-500/20 text-red-400 border-red-500/30',
};

interface DiamondOrdersSectionProps {
  orders: DiamondOrder[];
}

const DiamondOrdersSection = ({ orders }: DiamondOrdersSectionProps): JSX.Element | null => {
  if (!orders || orders.length === 0) return null;

  const formatDate = (d: Date) =>
    d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-gray-800 rounded-xl border border-gray-700 overflow-hidden"
      data-testid="diamond-orders-section"
    >
      <div className="p-5 border-b border-gray-700">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Gem className="w-5 h-5 text-primary-400" />
          Pedidos de Diamantes
        </h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-700 bg-gray-800/80">
              <th className="px-3 py-3 text-left text-gray-400 font-medium text-xs uppercase tracking-wider">Servicio</th>
              <th className="px-3 py-3 text-left text-gray-400 font-medium text-xs uppercase tracking-wider">ID Free Fire</th>
              <th className="px-3 py-3 text-left text-gray-400 font-medium text-xs uppercase tracking-wider">Precio</th>
              <th className="px-3 py-3 text-left text-gray-400 font-medium text-xs uppercase tracking-wider">Fecha</th>
              <th className="px-3 py-3 text-left text-gray-400 font-medium text-xs uppercase tracking-wider">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-700/50">
            {orders.map((order) => (
              <tr key={order.id} className="hover:bg-gray-700/20 transition-colors">
                <td className="px-3 py-2.5 text-gray-200">{order.serviceName}</td>
                <td className="px-3 py-2.5">
                  <span className="text-gray-200 font-mono text-xs">{order.freeFireId}</span>
                </td>
                <td className="px-3 py-2.5 text-gray-200">${order.price?.toLocaleString()}</td>
                <td className="px-3 py-2.5 text-gray-400 text-xs whitespace-nowrap">
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={11} />
                    {formatDate(order.createdAt)}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold border ${STATUS_STYLES[order.status] || 'bg-gray-500/20 text-gray-400 border-gray-500/30'}`}
                  >
                    {diamondStatusLabel(order.status)}
                  </span>
                  {order.status === 'rejected' && order.rejectReason && (
                    <p className="text-red-400/70 text-[11px] mt-1">Motivo: {order.rejectReason}</p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </motion.div>
  );
};

export default DiamondOrdersSection;
