"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export default function AuthForm() {
  const [mode, setMode] = useState("login"); // "login" | "signup"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setInfo("");

    // El email lo normalizamos (sin espacios, minúsculas) para evitar
    // que un espacio invisible del teclado del celu rompa el login.
    const cleanEmail = email.trim().toLowerCase();

    if (mode === "signup") {
      if (!name.trim()) {
        setError("Poné tu nombre.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Las contraseñas no coinciden. Revisalas.");
        return;
      }
    }

    setLoading(true);

    try {
      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (signUpError) throw signUpError;

        if (data.session && data.user) {
          // Email confirmation deshabilitada: ya quedamos logueados.
          const { error: profileError } = await supabase
            .from("profiles")
            .insert({ id: data.user.id, name: name.trim() });
          if (profileError) throw profileError;
        } else {
          setInfo(
            "Te mandamos un mail de confirmación. Confirmá tu cuenta y después iniciá sesión."
          );
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInError) throw signInError;
      }
    } catch (err) {
      setError(traducirError(err.message));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-screen">
      <h1 className="brand" style={{ fontSize: 30, textAlign: "center", marginBottom: 4 }}>
        🏠 MoraTareas
      </h1>
      <p className="sub" style={{ textAlign: "center", marginBottom: 24 }}>
        El que decide quién hace qué, sin discutir.
      </p>

      <div className="auth-card">
        {error && <div className="error-box">{error}</div>}
        {info && (
          <div className="error-box" style={{ background: "#e4efec", color: "#234A3F" }}>
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === "signup" && (
            <div className="field">
              <label>Tu nombre</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Como te dice tu familia"
                autoCapitalize="words"
                autoCorrect="off"
                required
              />
            </div>
          )}
          <div className="field">
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@mail.com"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck="false"
              autoComplete="email"
              required
            />
          </div>
          <div className="field">
            <label>Contraseña</label>
            <div style={{ position: "relative" }}>
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                minLength={6}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                style={{ paddingRight: 56 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                style={{
                  position: "absolute",
                  right: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  fontSize: 13,
                  color: "var(--teal, #234A3F)",
                }}
              >
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          </div>

          {mode === "signup" && (
            <div className="field">
              <label>Confirmar contraseña</label>
              <input
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repetí tu contraseña"
                minLength={6}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                autoComplete="new-password"
                required
              />
            </div>
          )}

          <button className="btn-primary" type="submit" disabled={loading}>
            {loading
              ? "Un segundo..."
              : mode === "signup"
              ? "Crear mi cuenta"
              : "Entrar"}
          </button>
        </form>

        <div className="auth-switch">
          {mode === "login" ? (
            <>
              ¿No tenés cuenta todavía?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError("");
                  setInfo("");
                }}
              >
                Creá la tuya
              </button>
            </>
          ) : (
            <>
              ¿Ya tenés cuenta?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                  setInfo("");
                }}
              >
                Iniciá sesión
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function traducirError(msg) {
  if (!msg) return "Algo salió mal, probá de nuevo.";
  if (msg.includes("Invalid login credentials"))
    return "Email o contraseña incorrectos.";
  if (msg.includes("User already registered"))
    return "Ese email ya tiene una cuenta. Iniciá sesión.";
  if (msg.includes("Password should be at least"))
    return "La contraseña debe tener al menos 6 caracteres.";
  return msg;
}