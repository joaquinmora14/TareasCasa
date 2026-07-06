"use client";

const TABS = [
  { id: "home", label: "Inicio", icon: "⚡" },
  { id: "ranking", label: "Ranking", icon: "🏆" },
  { id: "settings", label: "Ajustes", icon: "⚙️" },
];

export default function BottomNav({ active, onChange }) {
  return (
    <nav className="bottom-nav">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          className={`nav-btn ${active === tab.id ? "active" : ""}`}
          onClick={() => onChange(tab.id)}
        >
          <span className="nav-icon">{tab.icon}</span>
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
