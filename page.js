"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabaseClient";
import { hasSeenNotification, markNotificationSeen } from "@/lib/notifications";
import AuthForm from "@/components/AuthForm";
import BottomNav from "@/components/BottomNav";
import HomeTab from "@/components/HomeTab";
import RankingTab from "@/components/RankingTab";
import SettingsTab from "@/components/SettingsTab";
import NotificationModal from "@/components/NotificationModal";
import FamilyGate from "@/components/FamilyGate";

export default function Page() {
  const [authChecked, setAuthChecked] = useState(false);
  const [session, setSession] = useState(null);

  // Perfil propio y familia: se resuelven ANTES que el resto de los datos,
  // porque determinan qué pantalla mostrar (completar nombre / crear o
  // unirse a una familia / la app entera).
  const [myProfile, setMyProfile] = useState(null);
  const [profileChecked, setProfileChecked] = useState(false);
  const [family, setFamily] = useState(null);

  const [profiles, setProfiles] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [exclusions, setExclusions] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [adjustments, setAdjustments] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [activeTab, setActiveTab] = useState("home");

  const [notifQueue, setNotifQueue] = useState([]);
  const queuedKeysRef = useRef(new Set());

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const enqueueNotification = useCallback((key, notif) => {
    const myId = sessionRef.current?.user?.id;
    if (queuedKeysRef.current.has(key)) return;
    if (hasSeenNotification(myId, key)) return;
    queuedKeysRef.current.add(key);
    setNotifQueue((prev) => [...prev, { key, ...notif }]);
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      try {
        navigator.vibrate(120);
      } catch (_) {
        // algunos navegadores lo bloquean sin interacción previa; no pasa nada
      }
    }
  }, []);

  async function handleNotificationAction(actionKey) {
    const current = notifQueue[0];
    if (!current) return;
    const myId = sessionRef.current?.user?.id;
    markNotificationSeen(myId, current.key);
    setNotifQueue((prev) => prev.slice(1));
    if (current.onAction) {
      await current.onAction(actionKey);
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  // Paso 1: resolver el perfio propio (existe o no) y, si existe, si ya
  // tiene family_id. Esto vive separado de fetchAll porque tiene que pasar
  // SIEMPRE, incluso antes de que haya una familia con la que trabajar.
  const fetchProfile = useCallback(async () => {
    if (!session) return;
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .maybeSingle();

    if (error) console.error("Error cargando el perfil:", error.message);
    setMyProfile(data || null);
    setProfileChecked(true);

    if (data?.family_id) {
      const { data: fam, error: famErr } = await supabase
        .from("families")
        .select("*")
        .eq("id", data.family_id)
        .maybeSingle();
      if (famErr) console.error("Error cargando la familia:", famErr.message);
      setFamily(fam || null);
    } else {
      setFamily(null);
    }
  }, [session]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // Paso 2: recién si hay familia, traemos todo lo demás, filtrado a esa
  // familia (además de que RLS ya lo garantiza del lado del servidor).
  const familyId = family?.id;

  const fetchAll = useCallback(async () => {
    if (!session || !familyId) return;

    const [p, t, e, c, adj, tr, asg] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("family_id", familyId)
        .order("created_at", { ascending: true }),
      supabase
        .from("tasks")
        .select("*")
        .eq("family_id", familyId)
        .order("created_at", { ascending: true }),
      supabase.from("exclusions").select("*").eq("family_id", familyId),
      supabase
        .from("completions")
        .select("*")
        .eq("family_id", familyId)
        .order("completed_at", { ascending: false })
        .limit(500),
      supabase
        .from("point_adjustments")
        .select("*")
        .eq("family_id", familyId)
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("task_transfers")
        .select("*")
        .eq("family_id", familyId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("task_assignments")
        .select("*")
        .eq("family_id", familyId)
        .order("created_at", { ascending: true }),
    ]);

    if (p.error) console.error("Error cargando profiles:", p.error.message);
    if (p.data) setProfiles(p.data);
    if (t.data) setTasks(t.data);
    if (e.data) setExclusions(e.data);
    if (c.data) setCompletions(c.data);
    if (adj.data) setAdjustments(adj.data);
    if (tr.data) setTransfers(tr.data);
    if (asg.data) setAssignments(asg.data);
  }, [session, familyId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!session || !familyId) return;

    const filter = `family_id=eq.${familyId}`;
    const channel = supabase
      .channel(`family-${familyId}-changes`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter }, fetchAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles", filter }, fetchAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "exclusions", filter }, fetchAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "completions", filter }, fetchAll)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "point_adjustments", filter },
        fetchAll
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "task_transfers", filter },
        fetchAll
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "task_assignments", filter },
        fetchAll
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, familyId, fetchAll]);

  useEffect(() => {
    const myId = session?.user?.id;
    if (!myId) return;

    assignments.forEach((a) => {
      if (a.user_id !== myId) return;
      const task = tasks.find((t) => t.id === a.task_id);
      enqueueNotification(`assignment:${a.id}`, {
        emoji: "🎯",
        title: "¡Te toca una tarea!",
        body: task
          ? `${task.name} · ${task.points} pt${task.points > 1 ? "s" : ""}`
          : "",
        actions: [{ key: "ver", label: "Ir a verla", primary: true }],
        onAction: () => setActiveTab("home"),
      });
    });

    transfers.forEach((t) => {
      const task = tasks.find((tt) => tt.id === t.task_id);

      if (t.status === "pending" && t.to_user === myId) {
        const from = profiles.find((p) => p.id === t.from_user);
        const isReassign = t.kind === "reasignacion";
        enqueueNotification(`transfer-offer:${t.id}`, {
          emoji: isReassign ? "🙅" : "🎁",
          title: isReassign
            ? `${from ? from.name : "Alguien"} no puede con una tarea`
            : `${from ? from.name : "Alguien"} te ofrece una tarea`,
          body: task
            ? isReassign
              ? `${task.name} (sin cambio de puntos)`
              : `${task.name} · vale ${task.points * 2} pts para vos`
            : "",
          actions: [
            { key: "accept", label: "Aceptar", primary: true },
            { key: "reject", label: "Rechazar" },
          ],
          onAction: async (action) => {
            if (action === "accept") {
              await supabase.rpc("accept_task_transfer", { transfer_id: t.id });
            } else if (action === "reject") {
              await supabase.rpc("reject_task_transfer", { transfer_id: t.id });
            }
            fetchAll();
          },
        });
      }

      if ((t.status === "accepted" || t.status === "rejected") && t.from_user === myId) {
        const to = profiles.find((p) => p.id === t.to_user);
        enqueueNotification(`transfer-resolved:${t.id}`, {
          emoji: t.status === "accepted" ? "✅" : "❌",
          title:
            t.status === "accepted"
              ? `${to ? to.name : "Te la"} aceptó la tarea`
              : `${to ? to.name : "Alguien"} rechazó tu oferta`,
          body: task ? task.name : "",
          actions: [{ key: "ok", label: "Entendido", primary: true }],
        });
      }
    });
  }, [assignments, transfers, tasks, profiles, session, enqueueNotification, fetchAll]);

  if (!authChecked || (session && !profileChecked)) {
    return <div className="center-loading">Cargando...</div>;
  }

  if (!session) {
    return <AuthForm />;
  }

  if (!myProfile) {
    return (
      <CompleteProfile
        userId={session.user.id}
        onDone={async () => {
          await fetchProfile();
        }}
      />
    );
  }

  // Única pantalla posible mientras no tenga familia: crear una o unirse
  // con un código. No hay forma de "espiar" otras familias desde acá.
  if (!myProfile.family_id || !family) {
    return (
      <FamilyGate
        onDone={async () => {
          await fetchProfile();
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      <NotificationModal
        notification={notifQueue[0] || null}
        onAction={handleNotificationAction}
      />

      <header className="top">
        <div>
          <h1 className="brand">🏠 {family.name}</h1>
          <div className="sub">El que decide quién hace qué.</div>
        </div>
        <div className="tag" title="Código para invitar a la familia">
          #{family.code}
        </div>
      </header>

      <div className="screen">
        {activeTab === "home" && (
          <HomeTab
            profiles={profiles}
            tasks={tasks}
            exclusions={exclusions}
            completions={completions}
            adjustments={adjustments}
            transfers={transfers}
            assignments={assignments}
            currentUser={session.user}
            familyId={familyId}
            onChanged={fetchAll}
          />
        )}
        {activeTab === "ranking" && (
          <RankingTab
            profiles={profiles}
            tasks={tasks}
            completions={completions}
            adjustments={adjustments}
          />
        )}
        {activeTab === "settings" && (
          <SettingsTab
            profiles={profiles}
            tasks={tasks}
            exclusions={exclusions}
            completions={completions}
            adjustments={adjustments}
            currentUser={session.user}
            family={family}
            familyId={familyId}
            onChanged={fetchAll}
            onLeftFamily={async () => {
              await fetchProfile();
            }}
          />
        )}
      </div>

      <BottomNav active={activeTab} onChange={setActiveTab} />
    </div>
  );
}

function CompleteProfile({ userId, onDone }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSave(e) {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    setError("");
    const { error: err } = await supabase
      .from("profiles")
      .insert({ id: userId, name: name.trim() });

    if (err && err.code !== "23505") {
      setError(err.message);
      setSaving(false);
      return;
    }

    await onDone();
    setSaving(false);
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <h2 style={{ fontFamily: "'Baloo 2', sans-serif", marginTop: 0 }}>
          ¡Ya casi! ¿Cómo te llamás?
        </h2>
        {error && <div className="error-box">{error}</div>}
        <form onSubmit={handleSave}>
          <div className="field">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tu nombre"
              required
            />
          </div>
          <button className="btn-primary" type="submit" disabled={saving}>
            {saving ? "Guardando..." : "Listo"}
          </button>
        </form>
      </div>
    </div>
  );
}
