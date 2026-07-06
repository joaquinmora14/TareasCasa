"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { decideAssignment, pointsFor } from "@/lib/points";

export default function HomeTab({
  profiles,
  tasks,
  exclusions,
  completions,
  adjustments,
  transfers,
  assignments,
  currentUser,
  familyId,
  onChanged,
}) {
  // Tareas que todavía no tienen una decisión guardada (ver más abajo:
  // "assignments" son las decisiones ya tomadas y persistidas en la base,
  // una por tarea como máximo mientras estén sin resolver).
  const undecidedTasks = tasks.filter(
    (t) => !assignments.some((a) => a.task_id === t.id)
  );

  const [selectedTask, setSelectedTask] = useState(tasks[0]?.id || "");
  const [decideError, setDecideError] = useState(null);
  const [deciding, setDeciding] = useState(false);

  const [manualTask, setManualTask] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  // La tarea realmente seleccionada: si la que estaba elegida ya tiene una
  // decisión guardada (por ejemplo porque otro miembro de la familia la
  // decidió mientras tanto), caemos a la primera tarea sin decidir.
  const effectiveSelectedTask = undecidedTasks.some((t) => t.id === selectedTask)
    ? selectedTask
    : undecidedTasks[0]?.id || "";

  // Toca "Decidir quién la hace": sortea con la lógica de siempre y guarda
  // la decisión en la base al toque, para que no se pierda si se cierra la
  // app antes de marcarla como hecha.
  async function handleDecide() {
    if (!effectiveSelectedTask) return;
    setDecideError(null);

    const r = decideAssignment(
      effectiveSelectedTask,
      profiles,
      tasks,
      exclusions,
      completions,
      adjustments
    );
    if (r.error) {
      setDecideError(r.error);
      return;
    }

    setDeciding(true);
    const { error } = await supabase.from("task_assignments").insert({
      task_id: r.task.id,
      user_id: r.member.id,
      family_id: familyId,
    });
    setDeciding(false);

    if (error) {
      // Lo más probable es que alguien más ya haya decidido esta tarea
      // (justo ahora, o desde otro celular) y por eso choca con la fila
      // única por tarea. Refrescamos para mostrar la que quedó guardada.
      setDecideError(
        "Ya había una decisión guardada para esta tarea (quizás la tomó otra persona recién). Mirá abajo."
      );
    }
    onChanged();
  }

  // "Hice algo que no me tocaba": suma los puntos igual. Si esa tarea tenía
  // una decisión pendiente (por ejemplo se la habían asignado a otra
  // persona pero terminó haciéndola quien la loguea acá), la limpiamos para
  // que no quede una decisión "fantasma" sin sentido.
  async function handleLogExtra() {
    if (!manualTask || !currentUser) return;
    setSavingManual(true);
    const { error } = await supabase.from("completions").insert({
      task_id: manualTask,
      user_id: currentUser.id,
      family_id: familyId,
    });
    if (!error) {
      const pending = assignments.find((a) => a.task_id === manualTask);
      if (pending) {
        await supabase.from("task_assignments").delete().eq("id", pending.id);
      }
    }
    setSavingManual(false);
    if (!error) {
      setManualTask("");
      onChanged();
    }
  }

  async function acceptTransfer(id) {
    const { error } = await supabase.rpc("accept_task_transfer", { transfer_id: id });
    if (!error) onChanged();
  }

  async function rejectTransfer(id) {
    const { error } = await supabase.rpc("reject_task_transfer", { transfer_id: id });
    if (!error) onChanged();
  }

  async function cancelTransfer(id) {
    await supabase
      .from("task_transfers")
      .update({ status: "cancelled", resolved_at: new Date().toISOString() })
      .eq("id", id);
    onChanged();
  }

  const pendingForMe = (transfers || []).filter(
    (t) => t.status === "pending" && t.to_user === currentUser?.id
  );
  const pendingByMe = (transfers || []).filter(
    (t) => t.status === "pending" && t.from_user === currentUser?.id
  );

  const recent = [...completions]
    .sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at))
    .slice(0, 10);

  return (
    <div>
      {pendingForMe.length > 0 && (
        <div className="panel">
          <h2>🎁 Te ofrecieron estas tareas</h2>
          {pendingForMe.map((t) => {
            const task = tasks.find((tt) => tt.id === t.task_id);
            const from = profiles.find((p) => p.id === t.from_user);
            const isReassign = t.kind === "reasignacion";
            return (
              <div className="manage-row manage-row-top" key={t.id}>
                <span>
                  {isReassign ? (
                    <>
                      {from ? from.name : "?"} no está o no puede con &quot;
                      {task ? task.name : "?"}&quot; y te la pasa (sin cambio de puntos)
                    </>
                  ) : (
                    <>
                      {from ? from.name : "?"} te ofrece &quot;{task ? task.name : "?"}&quot;
                      {task ? ` (vale ${task.points * 2} pts para vos)` : ""}
                    </>
                  )}
                </span>
                <span style={{ display: "flex", gap: 8 }}>
                  <button className="btn-primary btn-small" onClick={() => acceptTransfer(t.id)}>
                    Aceptar
                  </button>
                  <button className="btn-ghost btn-small" onClick={() => rejectTransfer(t.id)}>
                    Rechazar
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {pendingByMe.length > 0 && (
        <div className="panel">
          <h2>📤 Ofertas que hiciste</h2>
          {pendingByMe.map((t) => {
            const task = tasks.find((tt) => tt.id === t.task_id);
            const to = profiles.find((p) => p.id === t.to_user);
            const isReassign = t.kind === "reasignacion";
            return (
              <div className="manage-row manage-row-top" key={t.id}>
                <span>
                  {isReassign ? (
                    <>
                      Le pasaste &quot;{task ? task.name : "?"}&quot; a {to ? to.name : "?"} (sin
                      puntos) — esperando que la tome
                    </>
                  ) : (
                    <>
                      Le ofreciste &quot;{task ? task.name : "?"}&quot; a {to ? to.name : "?"} —
                      esperando su confirmación
                    </>
                  )}
                </span>
                <button className="btn-ghost btn-small" onClick={() => cancelTransfer(t.id)}>
                  Cancelar
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="panel">
        <h2>⚡ Asignar una tarea</h2>
        {tasks.length === 0 ? (
          <div className="empty">
            Todavía no hay tareas creadas. Andá a Ajustes para crear la primera.
          </div>
        ) : undecidedTasks.length === 0 ? (
          <div className="empty">
            Todas las tareas ya tienen una decisión guardada. Resolvela abajo
            (marcala hecha o eliminala) para poder volver a decidir.
          </div>
        ) : (
          <>
            <div className="field">
              <label>Tarea</label>
              <select
                value={effectiveSelectedTask}
                onChange={(e) => {
                  setSelectedTask(e.target.value);
                  setDecideError(null);
                }}
              >
                {undecidedTasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.points} pt{t.points > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </div>
            <button className="btn-primary" onClick={handleDecide} disabled={deciding}>
              {deciding ? "Decidiendo..." : "Decidir quién la hace"}
            </button>

            {decideError && (
              <div className="reveal" style={{ background: "var(--danger)" }}>
                {decideError}
              </div>
            )}
          </>
        )}
      </div>

      {assignments.length > 0 && (
        <div className="panel">
          <h2>🎯 Decisiones pendientes</h2>
          <div className="sub" style={{ marginBottom: 10 }}>
            Ya se decidió quién la hace, y queda guardado aunque cierres la
            app. Marcala como hecha cuando la termines, o eliminala si al
            final no hacía falta esta vez.
          </div>
          {assignments.map((a) => (
            <AssignmentCard
              key={a.id}
              assignment={a}
              task={tasks.find((t) => t.id === a.task_id)}
              member={profiles.find((p) => p.id === a.user_id)}
              profiles={profiles}
              exclusions={exclusions}
              completions={completions}
              tasks={tasks}
              adjustments={adjustments}
              currentUser={currentUser}
              familyId={familyId}
              onChanged={onChanged}
            />
          ))}
        </div>
      )}

      <div className="panel">
        <h2>📝 Hice algo que no me tocaba</h2>
        <div className="sub" style={{ marginBottom: 10 }}>
          Por si te pidieron algo directamente, sin pasar por &quot;Decidir quién la
          hace&quot;. Igual suma los puntos de la tarea.
        </div>
        {tasks.length === 0 ? (
          <div className="empty">No hay tareas creadas todavía.</div>
        ) : (
          <>
            <div className="field">
              <select value={manualTask} onChange={(e) => setManualTask(e.target.value)}>
                <option value="">Elegir tarea...</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.points} pt{t.points > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </div>
            <button
              className="btn-secondary btn-block"
              onClick={handleLogExtra}
              disabled={!manualTask || savingManual}
            >
              {savingManual ? "Guardando..." : "Sumar de todos modos"}
            </button>
          </>
        )}
      </div>

      <div className="panel">
        <h2>📜 Historial reciente</h2>
        {recent.length === 0 ? (
          <div className="empty">Todavía no hay tareas completadas.</div>
        ) : (
          recent.map((c) => {
            const t = tasks.find((tt) => tt.id === c.task_id);
            const p = profiles.find((pp) => pp.id === c.user_id);
            const d = new Date(c.completed_at);
            return (
              <div className="hist-row" key={c.id}>
                {d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" })}{" "}
                {d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })} —{" "}
                {p ? p.name : "?"} hizo &quot;{t ? t.name : "?"}&quot;
                {c.points !== null && c.points !== undefined ? ` (${c.points} pts)` : ""}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

// Una decisión ya guardada en "task_assignments", esperando resolución:
// marcarla como hecha, cederla/pasarla, o eliminarla directamente porque al
// final no hacía falta esta vez. Cada card maneja su propio estado (target
// de transferencia, loaders, errores) para que puedan convivir varias
// decisiones pendientes al mismo tiempo sin pisarse.
function AssignmentCard({
  assignment,
  task,
  member,
  profiles,
  exclusions,
  completions,
  tasks,
  adjustments,
  currentUser,
  familyId,
  onChanged,
}) {
  const [saving, setSaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [transferTarget, setTransferTarget] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [autoReassigning, setAutoReassigning] = useState(false);
  const [autoReassignError, setAutoReassignError] = useState("");

  const isMyTurn = currentUser && assignment.user_id === currentUser.id;

  const transferTargets = profiles.filter((p) => {
    if (p.id === assignment.user_id) return false;
    const excluded = exclusions.some(
      (e) => e.task_id === assignment.task_id && e.user_id === p.id
    );
    return !excluded;
  });

  async function handleConfirm() {
    if (!isMyTurn) return;
    setSaving(true);
    const { error } = await supabase.from("completions").insert({
      task_id: assignment.task_id,
      user_id: assignment.user_id,
      family_id: familyId,
    });
    if (!error) {
      await supabase.from("task_assignments").delete().eq("id", assignment.id);
    }
    setSaving(false);
    if (!error) onChanged();
  }

  // Al final nadie tenía que hacerla esta vez: la borramos de la base sin
  // sumar ni restar puntos a nadie y sin dejar rastro, como si nunca se
  // hubiera decidido. Cualquiera de la familia puede hacerlo, no solo a
  // quien le tocaba.
  async function handleDiscard() {
    setDiscarding(true);
    await supabase.from("task_assignments").delete().eq("id", assignment.id);
    setDiscarding(false);
    onChanged();
  }

  async function handlePropose() {
    if (!isMyTurn || !transferTarget) return;
    setTransferring(true);
    setTransferError("");
    const { error } = await supabase.from("task_transfers").insert({
      task_id: assignment.task_id,
      from_user: currentUser.id,
      to_user: transferTarget,
      kind: "cesion",
      family_id: familyId,
    });
    if (!error) {
      await supabase.from("task_assignments").delete().eq("id", assignment.id);
    }
    setTransferring(false);
    if (error) {
      setTransferError(error.message);
    } else {
      onChanged();
    }
  }

  // "No está o no puede": en vez de dejar elegir a quién pasársela a mano,
  // se vuelve a sortear sola con la misma lógica de siempre (menos puntos
  // acumulados, después quien hizo algo hace más tiempo), excluyendo solo a
  // quien no está disponible esta vez. Sin intervención humana: nadie elige
  // a quién le toca.
  async function handleAutoReassign() {
    setAutoReassignError("");
    setAutoReassigning(true);

    const otros = profiles.filter((p) => p.id !== assignment.user_id);
    const r = decideAssignment(assignment.task_id, otros, tasks, exclusions, completions, adjustments);

    if (r.error) {
      setAutoReassignError("No hay nadie más disponible para esta tarea.");
      setAutoReassigning(false);
      return;
    }

    await supabase.from("task_assignments").delete().eq("id", assignment.id);
    const { error } = await supabase.from("task_assignments").insert({
      task_id: assignment.task_id,
      user_id: r.member.id,
      family_id: familyId,
    });

    setAutoReassigning(false);
    if (error) {
      setAutoReassignError(
        "No se pudo volver a sortear (puede que alguien más ya haya actuado sobre esta tarea)."
      );
    }
    onChanged();
  }

  return (
    <div className="reveal">
      <div className="eyebrow">le toca a</div>
      <div className="who">{member ? member.name : "?"}</div>
      <div className="why">
        {task ? task.name : "tarea eliminada"} · tiene{" "}
        {pointsFor(assignment.user_id, completions, tasks, adjustments)} pts acumulados
      </div>

      {isMyTurn ? (
        <>
          <div className="reveal-actions">
            <button
              className="btn-primary"
              style={{ background: "#fff", color: "var(--teal)" }}
              onClick={handleConfirm}
              disabled={saving}
            >
              {saving ? "Guardando..." : "Marcar como hecha"}
            </button>
            <button
              className="btn-ghost"
              style={{ color: "#fff", borderColor: "rgba(255,255,255,.4)" }}
              onClick={handleDiscard}
              disabled={discarding}
            >
              {discarding ? "Eliminando..." : "Eliminar"}
            </button>
          </div>
          <div className="why" style={{ marginTop: 10, opacity: 0.85 }}>
            ¿Al final no hacía falta esta vez? &quot;Eliminar&quot; la borra sin sumar
            ni restar puntos a nadie.
          </div>

          {transferTargets.length > 0 && (
            <details style={{ marginTop: 12 }}>
              <summary style={{ color: "#fff" }}>
                🔄 Si hay acuerdo, cedérsela a otro
              </summary>
              <div className="add-form" style={{ marginTop: 8 }}>
                <select
                  value={transferTarget}
                  onChange={(e) => setTransferTarget(e.target.value)}
                >
                  <option value="">Elegir a quién...</option>
                  {transferTargets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div
                className="why"
                style={{
                  background: "rgba(255,255,255,.15)",
                  padding: "8px 10px",
                  borderRadius: 8,
                  marginTop: 8,
                }}
              >
                {task ? task.name : "?"}: si acepta,{" "}
                {task ? task.points * 2 : "?"} pts para quien la reciba, y vos
                perdés 1 pt.
              </div>
              {transferError && (
                <div className="error-box" style={{ marginTop: 8 }}>
                  {transferError}
                </div>
              )}
              <button
                className="btn-secondary btn-small btn-block"
                style={{ marginTop: 8 }}
                onClick={handlePropose}
                disabled={!transferTarget || transferring}
              >
                {transferring ? "Enviando..." : "Ofrecerle la tarea"}
              </button>
            </details>
          )}
        </>
      ) : (
        <div className="reveal-actions" style={{ flexDirection: "column", gap: 8 }}>
          <div
            className="why"
            style={{ background: "rgba(255,255,255,.15)", padding: "8px 10px", borderRadius: 8 }}
          >
            Solo {member ? member.name : "?"} puede marcarla como hecha (o cederla con
            puntos), desde su propio celular. Para pasarla sin puntos porque no
            está o no puede, cualquiera puede hacerlo abajo.
          </div>
          <button
            className="btn-ghost"
            style={{ color: "#fff", borderColor: "rgba(255,255,255,.4)" }}
            onClick={handleDiscard}
            disabled={discarding}
          >
            {discarding ? "Eliminando..." : "Eliminar (nadie la hizo esta vez)"}
          </button>
        </div>
      )}

      {transferTargets.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div
            className="why"
            style={{
              background: "rgba(255,255,255,.15)",
              padding: "8px 10px",
              borderRadius: 8,
              marginBottom: 8,
            }}
          >
            {member ? member.name : "?"} no está o no puede: se vuelve a
            sortear sola entre el resto, sin elegir a nadie a mano.
          </div>
          {autoReassignError && (
            <div className="error-box" style={{ marginBottom: 8 }}>
              {autoReassignError}
            </div>
          )}
          <button
            className="btn-secondary btn-small btn-block"
            onClick={handleAutoReassign}
            disabled={autoReassigning}
          >
            {autoReassigning ? "Sorteando..." : "🎲 No está / no puede: volver a sortear"}
          </button>
        </div>
      )}
    </div>
  );
}