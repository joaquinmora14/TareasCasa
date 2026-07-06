"use client";

// Aviso invasivo: tapa el resto de la pantalla con un fondo oscuro y se
// muestra centrado. A diferencia del viejo cartelito de arriba (fácil de no
// ver, o de ignorar sin querer), este bloquea la interacción con el resto
// de la app hasta que se toca alguno de sus botones — "Aceptar"/"Rechazar"
// para ofertas, o "Entendido"/"Ir a verla" para avisos informativos.
//
// Reemplaza a ToastStack. Si hay varios avisos pendientes a la vez, page.js
// los va mostrando de a uno (cola), así nunca compiten entre sí ni tapan la
// pantalla con varios superpuestos.
export default function NotificationModal({ notification, onAction }) {
  if (!notification) return null;
  const { emoji, title, body, actions = [] } = notification;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        {emoji && <div className="modal-emoji">{emoji}</div>}
        <div className="modal-title">{title}</div>
        {body && <div className="modal-body">{body}</div>}
        <div className="modal-actions">
          {actions.map((a) => (
            <button
              key={a.key}
              className={a.primary ? "modal-btn-primary" : "modal-btn-secondary"}
              onClick={() => onAction(a.key)}
              disabled={a.disabled}
            >
              {a.disabled ? "Un segundo..." : a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}