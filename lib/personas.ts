// Maps the agent slug → human-friendly first name + accent color + role icon.
// Used by both UIs to render avatars and labels.

import {
  Server,
  Code2,
  Smartphone,
  Database,
  FlaskConical,
  ShieldCheck,
  Palette,
  Rocket,
  FileText,
  ScanSearch,
  CreditCard,
  Bot,
  User,
  type LucideIcon,
} from "lucide-react";

export type Persona = {
  name: string;
  role: string;
  icon: LucideIcon;
  color: string; // accent color used for avatar tint + ring
};

export const PERSONAS: Record<string, Persona> = {
  "agent-backend-api":       { name: "David", role: "Backend / API",  icon: Server,       color: "#7c8cff" },
  "agent-frontend-web":      { name: "Alex",  role: "Frontend (web)", icon: Code2,        color: "#3fb950" },
  "agent-mobile-app":        { name: "Priya", role: "Mobile",         icon: Smartphone,   color: "#d29922" },
  "agent-db-architect":      { name: "Ravi",  role: "Database",       icon: Database,     color: "#f0883e" },
  "agent-qa-tester":         { name: "Emma",  role: "QA",             icon: FlaskConical, color: "#a371f7" },
  "agent-security-reviewer": { name: "Sara",  role: "Security",       icon: ShieldCheck,  color: "#f85149" },
  "agent-ui-designer":       { name: "Maya",  role: "Design",         icon: Palette,      color: "#db61a2" },
  "agent-devops":            { name: "Liam",  role: "DevOps",         icon: Rocket,       color: "#2ecbe9" },
  "agent-tech-writer":       { name: "Iris",  role: "Tech writer",    icon: FileText,     color: "#56d364" },
  "agent-code-reviewer":     { name: "Noah",  role: "Code reviewer",  icon: ScanSearch,   color: "#bc8cff" },
  "agent-payments":          { name: "Aman",  role: "Payments",       icon: CreditCard,   color: "#ffd166" },
};

export function getPersona(slug: string | null | undefined): Persona {
  if (!slug) return { name: "Planner", role: "Project Planner", icon: Bot, color: "#7c8cff" };
  return PERSONAS[slug] ?? {
    name: slug.replace(/^agent-/, "").replace(/-/g, " "),
    role: "Specialist",
    icon: Bot,
    color: "#9aa3ad",
  };
}

export const PLANNER: Persona = {
  name: "Planner",
  role: "Project Planner",
  icon: Bot,
  color: "#7c8cff",
};

export const CEO: Persona = {
  name: "You",
  role: "CEO",
  icon: User,
  color: "#e7eaee",
};
