import {
  ArrowLeftRight, Banknote, ChartColumn, Receipt, ChartLine, ChartNoAxesCombined, ChartPie, Check, CreditCard, Ellipsis, FileText,
  Flag, House, Landmark, Lock, Moon, NotebookText, Repeat, Search, ShieldCheck, Sun, Activity, Building2, type LucideIcon,
} from 'lucide-react'

// Every icon in the app is a lucide-react icon. Names are strings because nav items, search results,
// and server-sent alerts ('budget', 'forecast', 'cards', ...) refer to icons by name.
const MAP: Record<string, LucideIcon> = {
  overview: House,
  budget: ChartPie,
  goals: Flag,
  dashboard: ChartColumn,
  transactions: ArrowLeftRight,
  review: ShieldCheck,
  income: Banknote,
  mortgage: Building2,
  proptax: Receipt,
  accounts: Landmark,
  recurring: Repeat,
  forecast: ChartLine,
  taxes: FileText,
  projection: ChartNoAxesCombined,
  recap: NotebookText,
  search: Search,
  more: Ellipsis,
  lock: Lock,
  sun: Sun,
  moon: Moon,
  cards: CreditCard,
  health: Activity,
  check: Check,
}

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const C = MAP[name] || Ellipsis
  return <C size={size} strokeWidth={1.75} aria-hidden focusable={false} />
}
