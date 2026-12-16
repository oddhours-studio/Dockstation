export interface NavItem {
  id: string;
  label: string;
  href: string;
  phaseLabel?: string;
}

export const WORKSPACE_NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Home", href: "/" },
  { id: "goals", label: "Goals", href: "/goals" },
  { id: "ce", label: "Study Plan", href: "/ce" },
  {
    id: "placement",
    label: "Placement Prep",
    href: "/placement",
  },
  { id: "social", label: "Social Life", href: "/social" },
  {
    id: "calendar",
    label: "Calendar",
    href: "/calendar",
  },
  { id: "hagen", label: "Ask Hagen", href: "/hagen" },
];
