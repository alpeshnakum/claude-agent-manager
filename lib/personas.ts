// Maps the agent slug → human-friendly first name + accent color + emoji role tag.
// Used by the simple chat UI to render avatars and labels.

export type Persona = {
  name: string;
  role: string;
  emoji: string;
  color: string; // tailwind hex color value used for avatar bg
};

export const PERSONAS: Record<string, Persona> = {
  "agent-backend-api":       { name: "David", role: "Backend / API",      emoji: "🛠",  color: "#7c8cff" },
  "agent-frontend-web":      { name: "Alex",  role: "Frontend (web)",     emoji: "💻", color: "#3fb950" },
  "agent-mobile-app":        { name: "Priya", role: "Mobile",             emoji: "📱", color: "#d29922" },
  "agent-db-architect":      { name: "Ravi",  role: "Database",           emoji: "🗄",  color: "#f0883e" },
  "agent-qa-tester":         { name: "Emma",  role: "QA",                 emoji: "🧪", color: "#a371f7" },
  "agent-security-reviewer": { name: "Sara",  role: "Security",           emoji: "🛡",  color: "#f85149" },
  "agent-ui-designer":       { name: "Maya",  role: "Design",             emoji: "🎨", color: "#db61a2" },
  "agent-devops":            { name: "Liam",  role: "DevOps",             emoji: "🚀", color: "#2ecbe9" },
  "agent-tech-writer":       { name: "Iris",  role: "Tech writer",        emoji: "📝", color: "#56d364" },
  "agent-code-reviewer":     { name: "Noah",  role: "Code reviewer",      emoji: "🔎", color: "#bc8cff" },
  "agent-payments":          { name: "Aman",  role: "Payments",           emoji: "💳", color: "#ffd166" },
};

export function getPersona(slug: string | null | undefined): Persona {
  if (!slug) return { name: "Planner", role: "Project Planner", emoji: "🤖", color: "#7c8cff" };
  return PERSONAS[slug] ?? {
    name: slug.replace(/^agent-/, "").replace(/-/g, " "),
    role: "Specialist",
    emoji: "🤖",
    color: "#9aa3ad",
  };
}

export const PLANNER: Persona = {
  name: "Planner",
  role: "Project Planner",
  emoji: "🤖",
  color: "#7c8cff",
};

export const CEO: Persona = {
  name: "You",
  role: "CEO",
  emoji: "👤",
  color: "#e7eaee",
};
