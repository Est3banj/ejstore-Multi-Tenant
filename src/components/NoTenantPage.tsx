import MeshBackground from './MeshBackground';

const NoTenantPage = ({ onRetry }: { onRetry?: () => void }): JSX.Element => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-black px-4 relative">
      <MeshBackground />
      <div className="text-center max-w-md relative z-10">
        <div className="text-6xl mb-6">🏪</div>
        <h1 className="text-3xl font-bold text-white mb-4">
          {onRetry ? 'No pudimos cargar la tienda' : 'Tienda no encontrada'}
        </h1>
        <p className="text-white/70 mb-6">
          {onRetry
            ? 'No pudimos consultar la tienda en este momento. Revisá tu conexión e intentá de nuevo.'
            : 'No pudimos encontrar la tienda de este enlace. Revisá que el enlace esté completo o pedile uno actualizado a la tienda.'}
        </p>
        <div className="glass p-4 rounded-lg text-left">
          {onRetry && (
            <button type="button" onClick={onRetry} className="block mb-4 px-4 py-2 rounded-lg bg-white text-black font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
              Reintentar
            </button>
          )}
          <a href="/" className="text-white/70 text-sm underline">Volver al inicio</a>
        </div>
      </div>
    </div>
  );
};

export default NoTenantPage;
