"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { pointsFor } from "@/lib/points";

export default function SettingsTab({
  profiles,
  tasks,
  exclusions,
  completions,
  adjustments,
  currentUser,
  family,
  familyId,
  onChanged,
  onLeftFamily,
}) {
  const [taskName, setTaskName] = useState("");
  const [taskPoints, setTaskPoints] = useState("1");

  async function addTask() {
    const name = taskName.trim();
    const points = parseInt(taskPoints, 10) || 1;
    if (!name) return;
    const { error } = await supabase
      .from("tasks")
      .insert({ name, points, family_id: familyId });
    if (!error) {
      setTaskName("");
      setTaskPoints("1");
      onChanged();
    }
  }

  async function removeTask(id) {
    await supabase.from("tasks").delete().eq("id", id);
    onChanged();
  }

  async function toggleExclusion(userId, taskId) {
    const existing = exclusions.find(
      (e) => e.user_id === userId && e.task_id === taskId
    );
    if (existing) {
      await supabase
        .from("exclusions")
        .delete()
        .eq("user_id", userId)
        .eq("task_id", taskId);
    } else {
      await supabase
        .from("exclusions")
        .insert({ user_id: userId, task_id: taskId, family_id: familyId });
    }
    onChanged();
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  return (
    <div>
      <FamilyPanel family={family} onLeftFamily={onLeftFamily} />

      <div className="panel">
        <h2>👨‍👩‍👧‍👦 Integrantes</h2>
        {profiles.length === 0 ? (
          <div className="empty">Nadie se registró todavía.</div>
        ) : (
          profiles.map((m) => (
            <div className="manage-row" key={m.id}>
              <div className="manage-row-top">
                <span>
                  <strong>{m.name}</strong> — {pointsFor(m.id, completions, tasks, adjustments)} pts
                </span>
              </div>
              <details>
                <summary>No puede hacer...</summary>
                <div className="excl-list">
                  {tasks.length === 0 && (
                    <span className="empty">Sin tareas creadas</span>
                  )}
                  {tasks.map((t) => {
                    const active = exclusions.some(
                      (e) => e.user_id === m.id && e.task_id === t.id
                    );
                    return (
                      <span
                        key={t.id}
                        className={`excl-chip ${active ? "active" : ""}`}
                        onClick={() => toggleExclusion(m.id, t.id)}
                      >
                        {t.name}
                      </span>
                    );
                  })}
                </div>
              </details>
            </div>
          ))
        )}
      </div>

      <div className="panel">
        <h2>✅ Tareas</h2>
        {tasks.length === 0 ? (
          <div className="empty">No hay tareas todavía.</div>
        ) : (
          tasks.map((t) => (
            <div className="manage-row manage-row-top" key={t.id}>
              <span>{t.name}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="pill">
                  {t.points} pt{t.points > 1 ? "s" : ""}
                </span>
                <button className="btn-ghost btn-small" onClick={() => removeTask(t.id)}>
                  Quitar
                </button>
              </span>
            </div>
          ))
        )}

        <details style={{ marginTop: 10 }}>
          <summary>+ Agregar tarea nueva</summary>
          <div className="add-form">
            <input
              type="text"
              placeholder="Nombre de la tarea"
              value={taskName}
              onChange={(e) => setTaskName(e.target.value)}
            />
            <input
              type="number"
              placeholder="Puntos"
              min={1}
              style={{ maxWidth: 90 }}
              value={taskPoints}
              onChange={(e) => setTaskPoints(e.target.value)}
            />
          </div>
          <button
            className="btn-secondary btn-small btn-block"
            style={{ marginTop: 8 }}
            onClick={addTask}
          >
            Crear tarea
          </button>
        </details>
      </div>

      <div className="panel">
        <h2>👤 Tu cuenta</h2>
        <div className="sub" style={{ marginBottom: 12 }}>
          {currentUser?.email}
        </div>
        <button className="btn-danger btn-block" onClick={handleSignOut}>
          Cerrar sesión
        </button>
      </div>

      <DeleteMemberPanel profiles={profiles} onChanged={onChanged} />
    </div>
  );
}

// Muestra el código para invitar gente (también está siempre arriba, en el
// header) y permite salir de la familia actual. Salir no borra el
// historial de la persona dentro de esa familia, solo la desvincula: si se
// arrepiente, puede volver a unirse con el mismo código.
function FamilyPanel({ family, onLeftFamily }) {
  const [copied, setCopied] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  async function copyCode() {
    if (!family) return;
    try {
      await navigator.clipboard.writeText(family.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (_) {
      // Si el navegador no deja copiar (ej. sin permisos), no pasa nada:
      // el código sigue bien visible para copiarlo a mano.
    }
  }

  async function handleLeave() {
    setLeaving(true);
    setError("");
    const { error: err } = await supabase.rpc("leave_family");
    setLeaving(false);
    if (err) {
      setError(err.message);
      return;
    }
    await onLeftFamily();
  }

  return (
    <div className="panel">
      <h2>🏠 {family ? family.name : "Tu familia"}</h2>
      <div className="sub" style={{ marginBottom: 10 }}>
        Compartí este código para que se sumen nuevos integrantes:
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div
          style={{
            fontFamily: "'Space Mono', monospace",
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: 6,
            background: "var(--teal, #234A3F)",
            color: "#fff",
            borderRadius: 10,
            padding: "10px 18px",
          }}
        >
          {family ? family.code : "----"}
        </div>
        <button className="btn-ghost btn-small" onClick={copyCode}>
          {copied ? "¡Copiado!" : "Copiar"}
        </button>
      </div>

      {error && <div className="error-box">{error}</div>}

      {!confirming ? (
        <button className="btn-ghost btn-block" onClick={() => setConfirming(true)}>
          Salir de esta familia
        </button>
      ) : (
        <div>
          <div className="sub" style={{ marginBottom: 10 }}>
            ¿Seguro? Vas a tener que volver a unirte con el código para
            entrar de nuevo.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="btn-danger btn-block"
              onClick={handleLeave}
              disabled={leaving}
            >
              {leaving ? "Saliendo..." : "Sí, salir"}
            </button>
            <button
              className="btn-ghost btn-block"
              onClick={() => setConfirming(false)}
              disabled={leaving}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Zona de administrador: borra a un integrante de la familia (y, en
// cascada, todo su historial de tareas y puntos). Pide dos cosas antes de
// dejar tocar el botón: el código de administrador (el mismo que se definió
// al crear la familia, validado adentro de Supabase, nunca acá) y escribir
// el nombre exacto de la persona, para que no sea un solo click accidental.
function DeleteMemberPanel({ profiles, onChanged }) {
  const [targetId, setTargetId] = useState("");
  const [code, setCode] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const target = profiles.find((p) => p.id === targetId);
  const expectedConfirm = target ? target.name.trim().toUpperCase() : "";
  const canConfirm =
    !!target && code.trim().length > 0 && confirmText.trim().toUpperCase() === expectedConfirm;

  async function handleDelete() {
    if (!canConfirm) return;
    setLoading(true);
    setError("");
    const { error: err } = await supabase.rpc("delete_family_member", {
      target_user_id: target.id,
      code: code.trim(),
    });
    setLoading(false);
    if (err) {
      setError(err.message.includes("Código incorrecto") ? "Código incorrecto." : err.message);
      return;
    }
    setTargetId("");
    setCode("");
    setConfirmText("");
    onChanged();
  }

  return (
    <div className="panel">
      <h2>🔒 Eliminar un integrante</h2>
      <div className="sub" style={{ marginBottom: 12 }}>
        Acción sensible: pide el código de administrador de la familia.
        Borra a esa persona y todo su historial de tareas y puntos, para
        siempre.
      </div>

      {profiles.length === 0 ? (
        <div className="empty">No hay nadie para eliminar.</div>
      ) : (
        <>
          <div className="field">
            <label>Integrante</label>
            <select
              value={targetId}
              onChange={(e) => {
                setTargetId(e.target.value);
                setConfirmText("");
                setError("");
              }}
            >
              <option value="">Elegir...</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {target && (
            <>
              <div className="field">
                <label>Código de administrador</label>
                <input
                  type="password"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="••••"
                />
              </div>
              <div className="field">
                <label>Escribí &quot;{expectedConfirm}&quot; para confirmar</label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder={expectedConfirm}
                />
              </div>
              {error && <div className="error-box">{error}</div>}
              <button
                className="btn-danger btn-block"
                style={{ border: "1px solid var(--danger)" }}
                onClick={handleDelete}
                disabled={!canConfirm || loading}
              >
                {loading ? "Eliminando..." : `Eliminar a ${target.name} definitivamente`}
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
