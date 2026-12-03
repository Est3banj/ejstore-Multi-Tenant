import React from 'react';
import { useNavigate } from 'react-router-dom';
import { captureException } from '../services/sentry';
import { withTenantParam } from '../utils/tenantUrl';

interface Props {
  error: Error;
  resetError: () => void;
}

const RouteFallback: React.FC<Props> = ({ error, resetError }) => {
  const navigate = useNavigate();

  const handleRetry = () => {
    resetError();
  };

  const handleReport = () => {
    const eventId = captureException(error, {
      tags: {
        component: 'RouteFallback',
        route: window.location.pathname,
      },
    });
    alert(eventId ? 'Reporte registrado. Gracias por ayudarnos a mejorar.' : 'No pudimos registrar el reporte. Intentá de nuevo más tarde.');
  };

  const handleGoHome = () => {
    navigate(withTenantParam('/'));
  };

  const errorCode = error.message.split(':')[0] || 'UNKNOWN_ERROR';

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '50vh',
      padding: '24px',
      textAlign: 'center',
      backgroundColor: '#fafafa',
      borderRadius: '8px',
      margin: '24px',
    }}>
      <div style={{ fontSize: '48px', marginBottom: '16px' }}>😕</div>
      <h2 style={{ margin: '0 0 8px', color: '#333' }}>Algo salió mal</h2>
      <p style={{ margin: '0 0 16px', color: '#666', maxWidth: '400px' }}>
        No pudimos cargar esta página. Podés reintentar o volver al inicio.
      </p>
      {import.meta.env.DEV && <div style={{
        backgroundColor: '#fff3cd', 
        border: '1px solid #ffc107', 
        borderRadius: '4px', 
        padding: '8px 12px', 
        marginBottom: '16px',
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#856404'
      }}>
        Código de error: <strong>{errorCode}</strong>
      </div>}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          onClick={handleRetry}
          style={{
            padding: '10px 20px',
            backgroundColor: '#1976d2',
            color: 'white',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          Reintentar
        </button>
        <button
          onClick={handleReport}
          style={{
            padding: '10px 20px',
            backgroundColor: '#fff',
            color: '#1976d2',
            border: '1px solid #1976d2',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          Reportar error
        </button>
        <button
          onClick={handleGoHome}
          style={{
            padding: '10px 20px',
            backgroundColor: '#fff',
            color: '#666',
            border: '1px solid #ccc',
            borderRadius: '4px',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          Volver al inicio
        </button>
      </div>
      {import.meta.env.DEV && <details style={{ marginTop: '24px', textAlign: 'left', maxWidth: '600px', width: '100%' }}>
        <summary style={{ cursor: 'pointer', color: '#666' }}>Detalles técnicos</summary>
        <pre style={{ 
          backgroundColor: '#f5f5f5', 
          padding: '12px', 
          borderRadius: '4px', 
          overflow: 'auto', 
          fontSize: '12px',
          color: '#333',
          maxHeight: '200px'
        }}>
          {error.stack || error.message}
        </pre>
      </details>}
    </div>
  );
};

export default RouteFallback;
