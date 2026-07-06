// Devuelve el inicio (lunes 00:00) y fin (siguiente lunes) de la semana actual.
export function weekRange(reference = new Date()) {
  const now = new Date(reference);
  const day = (now.getDay() + 6) % 7; // lunes = 0
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(now.getDate() - day);
  const end = new Date(start);
  end.setDate(start.getDate() + 7);
  return { start, end };
}

// Suma los puntos de un usuario: completions (usando el override "points" de
// la fila si existe, o si no los puntos de la tarea) + ajustes sueltos
// (point_adjustments, ej. el -1 de ceder una tarea).
export function pointsFor(userId, completions, tasks, adjustments = [], fromTs, toTs) {
  const fromCompletions = completions
    .filter((c) => {
      if (c.user_id !== userId) return false;
      if (fromTs === undefined) return true;
      const ts = new Date(c.completed_at).getTime();
      return ts >= fromTs && ts < toTs;
    })
    .reduce((sum, c) => {
      if (c.points !== null && c.points !== undefined) return sum + c.points;
      const task = tasks.find((t) => t.id === c.task_id);
      return sum + (task ? task.points : 0);
    }, 0);

  const fromAdjustments = (adjustments || [])
    .filter((a) => {
      if (a.user_id !== userId) return false;
      if (fromTs === undefined) return true;
      const ts = new Date(a.created_at).getTime();
      return ts >= fromTs && ts < toTs;
    })
    .reduce((sum, a) => sum + a.points, 0);

  return fromCompletions + fromAdjustments;
}

export function lastDoneTs(userId, completions) {
  const mine = completions.filter((c) => c.user_id === userId);
  if (mine.length === 0) return 0;
  return Math.max(...mine.map((c) => new Date(c.completed_at).getTime()));
}

// Decide quién debería hacer una tarea: el elegible (no excluido) con menos
// puntos acumulados; en empate, quien hizo algo hace más tiempo.
export function decideAssignment(taskId, profiles, tasks, exclusions, completions, adjustments = []) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return { error: "La tarea no existe." };

  const excludedIds = exclusions
    .filter((e) => e.task_id === taskId)
    .map((e) => e.user_id);

  const eligible = profiles.filter((p) => !excludedIds.includes(p.id));
  if (eligible.length === 0) {
    return { error: "Nadie puede hacer esta tarea (todos están excluidos)." };
  }

  const ranked = [...eligible].sort((a, b) => {
    const pa = pointsFor(a.id, completions, tasks, adjustments);
    const pb = pointsFor(b.id, completions, tasks, adjustments);
    if (pa !== pb) return pa - pb;
    return lastDoneTs(a.id, completions) - lastDoneTs(b.id, completions);
  });

  return { task, member: ranked[0] };
}