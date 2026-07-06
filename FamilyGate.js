"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";

// Pantalla que ve cualquier usuario ya registrado/logueado que todavía no
// pertenece a ninguna familia. Es la ÚNICA pantalla posible en ese estado:
// no hay forma de listar ni espiar otras familias, solo crear la propia o
// unirse a una existente sabiendo su código de 4 dígitos.
export default function FamilyGate({ onDone }) {
  const [mode, setMode] = useState("start"); // "start" | "create" | "join" | "created"
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [newFamily, setNewFamily] = useState(null);

  // --- Crear familia -------------------------------------------------------
  const [familyName, setFamilyName] = useState("");
  const [adminPin, setAdminPin] = useState("");
  const [adminPinConfirm, setAdminPinConfirm] = useState("");

  async function handleCreate(e) {
    e.preventDefault();
    setError("");
    if (!familyName.trim()) {
      setError("Poné un nombre para la familia.");
      return;
    }
    if (adminPin.trim().length < 4) {
      setError("El código de administrador debe tener al menos 4 caracteres.");
      return;
    }
    if (adminPin !== adminPinConfirm) {
      setError("Los códigos de administrador no coinciden.");
      return;
    }

    setLoading(true);
    const { data, error: err } = await supabase.rpc("create_family", {
      p_name: familyName.trim(),
      p_pin: adminPin.trim(),
    });
    setLoading(false);

    if (err) {
      setError(err.message);
      return;
    }

    // Mostramos el código una vez, bien grande, antes de entrar a la app,
    // para que quede claro que hay que compartirlo con el resto de la
    // familia (por WhatsApp, de palabra, como sea).
    setNewFamily(data);
    setMode("created");
  }

  // --- Unirse a familia ------------------------------------------------------
  const [joinCode, setJoinCode] = useState("");

  async function handleJoin(e) {
    e.preventDefault();
    setError("");
    if (joinCode.trim().length !== 4) {
      setError("El código tiene 4 dígitos.");
      return;
    }
    setLoading(true);
    const { error: err } = await supabase.rpc("join_family_by_code", {
      p_code: joinCode.trim(),
    });
    setLoading(false);

    if (err) {
      setError(err.message);
      return;
    }
    await onDone();
  }

  if (mode === "created" && newFamily) {
    return (
      <div className="auth-screen">
        <div className="auth-card" style={{ textAlign: "center" }}>
          <h2 style={{ fontFamily: "'Baloo 2', sans-serif", marginTop: 0 }}>
            🎉 ¡{newFamily.name} ya existe!
          </h2>
          <p className="sub" style={{ marginBottom: 8 }}>
            Compartí este código con el resto de tu familia para que se unan:
          </p>
          <div
            style={{
              fontFamily: "'Space Mono', monospace",
              fontSize: 40,
              fontWeight: 700,
              letterSpacing: 6,
              background: "var(--teal, #234A3F)",
              color: "#fff",
              borderRadius: 12,
              padding: "16px 0",
              margin: "16px 0",
            }}
          >
            {newFamily.code}
          </div>
          <p className="sub" style={{ marginBottom: 20 }}>
            También lo vas a poder ver más tarde arriba de la pantalla, y en
            Ajustes.
          </p>
          <button className="btn-primary btn-block" onClick={onDone}>
            Entrar a {newFamily.name}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-screen">
      <h1 className="brand" style={{ fontSize: 30, textAlign: "center", marginBottom: 4 }}>
        🏠 Bienvenido/a
      </h1>
      <p className="sub" style={{ textAlign: "center", marginBottom: 24 }}>
        Antes de arrancar, necesitás estar en una familia.
      </p>

      <div className="auth-card">
        {error && <div className="error-box">{error}</div>}

        {mode === "start" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <button
              className="btn-primary btn-block"
              onClick={() => {
                setError("");
                setMode("create");
              }}
            >
              ✨ Crear una familia nueva
            </button>
            <button
              className="btn-secondary btn-block"
              onClick={() => {
                setError("");
                setMode("join");
              }}
            >
              🔑 Unirme con un código
            </button>
          </div>
        )}

        {mode === "create" && (
          <form onSubmit={handleCreate}>
            <div className="field">
              <label>Nombre de la familia</label>
              <input
                type="text"
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder="Ej: Los García, Casa de la playa..."
                autoFocus
                required
              />
            </div>
            <div className="field">
              <label>Código de administrador</label>
              <input
                type="password"
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value)}
                placeholder="Mínimo 4 caracteres"
                minLength={4}
                required
              />
            </div>
            <div className="field">
              <label>Repetí el código de administrador</label>
              <input
                type="password"
                value={adminPinConfirm}
                onChange={(e) => setAdminPinConfirm(e.target.value)}
                placeholder="De nuevo, para confirmar"
                minLength={4}
                required
              />
            </div>
            <div className="sub" style={{ marginBottom: 12 }}>
              Este código lo vas a necesitar más adelante si querés eliminar a
              un integrante de la familia. Guardalo en un lugar seguro.
            </div>
            <button className="btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? "Creando..." : "Crear familia"}
            </button>
            <button
              type="button"
              className="btn-ghost btn-block"
              style={{ marginTop: 8 }}
              onClick={() => {
                setError("");
                setMode("start");
              }}
            >
              Volver
            </button>
          </form>
        )}

        {mode === "join" && (
          <form onSubmit={handleJoin}>
            <div className="field">
              <label>Código de la familia</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={4}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, ""))}
                placeholder="4 dígitos"
                autoFocus
                required
                style={{
                  fontFamily: "'Space Mono', monospace",
                  fontSize: 24,
                  letterSpacing: 8,
                  textAlign: "center",
                }}
              />
            </div>
            <div className="sub" style={{ marginBottom: 12 }}>
              Pedile el código a quien ya está en tu familia dentro de la
              app: lo tiene siempre visible arriba de la pantalla.
            </div>
            <button className="btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? "Uniéndome..." : "Unirme"}
            </button>
            <button
              type="button"
              className="btn-ghost btn-block"
              style={{ marginTop: 8 }}
              onClick={() => {
                setError("");
                setMode("start");
              }}
            >
              Volver
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
