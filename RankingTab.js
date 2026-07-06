"use client";

import { useState } from "react";
import { pointsFor, weekRange } from "@/lib/points";

export default function RankingTab({ profiles, tasks, completions, adjustments }) {
  const [mode, setMode] = useState("week");

  let fromTs, toTs, label = "";
  if (mode === "week") {
    const { start, end } = weekRange();
    fromTs = start.getTime();
    toTs = end.getTime();
    const opts = { day: "2-digit", month: "2-digit" };
    label = `Semana del ${start.toLocaleDateString("es-AR", opts)} al ${new Date(
      end.getTime() - 1
    ).toLocaleDateString("es-AR", opts)}`;
  }

  const ranked = profiles
    .map((p) => ({ ...p, pts: pointsFor(p.id, completions, tasks, adjustments, fromTs, toTs) }))
    .sort((a, b) => b.pts - a.pts);

  const top3 = ranked.slice(0, 3);
  const classes = ["gold", "silver", "bronze"];

  return (
    <div className="panel">
      <h2>🏆 Marcador</h2>
      <div className="toggle-row">
        <button
          className={`btn-ghost btn-small toggle-btn ${mode === "week" ? "active" : ""}`}
          onClick={() => setMode("week")}
        >
          Esta semana
        </button>
        <button
          className={`btn-ghost btn-small toggle-btn ${mode === "total" ? "active" : ""}`}
          onClick={() => setMode("total")}
        >
          Histórico
        </button>
      </div>
      {label && <div className="sub" style={{ marginBottom: 10 }}>{label}</div>}

      {profiles.length === 0 ? (
        <div className="empty">Todavía no hay nadie registrado.</div>
      ) : (
        <>
          <div className="podium">
            {top3.map((m, i) => (
              <div className={`pod-spot ${classes[i]}`} key={m.id}>
                <div className="rank">#{i + 1}</div>
                <div className="name">{m.name}</div>
                <div className="pts">{m.pts}</div>
              </div>
            ))}
          </div>
          <ul className="ranklist">
            {ranked.map((m, i) => (
              <li key={m.id}>
                <span>{i + 1}. {m.name}</span>
                <span className="pts">{m.pts} pts</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}