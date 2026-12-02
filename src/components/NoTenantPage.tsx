import MeshBackground from './MeshBackground';

const NoTenantPage = (): JSX.Element => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-black px-4 relative">
      <MeshBackground />
      <div className="text-center max-w-md relative z-10">
        <div className="text-6xl mb-6">🏪</div>
        <h1 className="text-3xl font-bold text-white mb-4">
          Tienda no encontrada
        </h1>
        <p className="text-white/70 mb-6">
          No pudimos encontrar la tienda de este enlace. Revisá que el enlace esté completo o pedile uno actualizado a la tienda.
        </p>
        <div className="glass p-4 rounded-lg text-left">
          <a href="/" className="text-white/70 text-sm underline">Volver al inicio</a>
        </div>
      </div>
    </div>
  );
};

export default NoTenantPage;
