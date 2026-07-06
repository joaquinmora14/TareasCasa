// Guarda, por usuario y por dispositivo, qué avisos invasivos ya se
// mostraron. Esto evita que el mismo aviso ("te toca tal tarea", "fulano
// aceptó tu oferta") aparezca de nuevo cada vez que se abre la app o se
// refresca el estado — pero sí aparece la primera vez, incluso si esa
// primera vez es recién al abrir la app (no en el momento exacto en que
// pasó, si el celu estaba cerrado o en otra pestaña).
//
// Es "por dispositivo" a propósito: vive en localStorage, no en la base de
// datos, porque estos avisos son una ayuda de UI (que no te lo pierdas),
// no un dato que la familia necesite compartir.

const PREFIX = "moratareas_seen_v1";

function keyFor(userId) {
  return `${PREFIX}:${userId || "anon"}`;
}

function readSeen(userId) {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(keyFor(userId));
    return new Set(raw ? JSON.parse(raw) : []);
  } catch (_) {
    return new Set();
  }
}

function writeSeen(userId, set) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyFor(userId), JSON.stringify(Array.from(set)));
  } catch (_) {
    // Si falla (ej. modo privado de Safari sin storage disponible), no
    // rompemos nada; en el peor caso un aviso se repite una vez de más.
  }
}

export function hasSeenNotification(userId, key) {
  return readSeen(userId).has(key);
}

export function markNotificationSeen(userId, key) {
  const set = readSeen(userId);
  set.add(key);
  writeSeen(userId, set);
}