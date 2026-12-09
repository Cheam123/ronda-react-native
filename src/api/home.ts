import { api } from './client';
import type { Abilities, RiskLevel, TaskStatus } from './types';

/** A task row in the day view (HomeController::dayAtAGlance). */
export interface DayTask {
  id: number;
  reference: string | null;
  title: string;
  lead_id: number | null;
  lead_name: string | null;
  status: TaskStatus;
  status_label: string;
  due_date: string | null;
  due_time: string | null;
  appointment_at: string | null;
  risk: RiskLevel;
  risk_reason: string | null;
}

export interface PlannedVisit {
  ife_report_id: number;
  lead_id: number | null;
  outlet: string | null;
  plan: string | null;
  location: string | null;
}

export interface FormStep {
  entry_id: number;
  record_title: string | null;
  reference: string | null;
  form_name: string | null;
  stage_name: string | null;
  stage_type: 'fill' | 'approval' | 'cc' | null;
  submitted_at: string | null;
}

export interface DayAtAGlance {
  date: string;
  counts: {
    tasks_due: number;
    appointments: number;
    visits_planned: number;
    form_steps: number;
    /** Overdue included. */
    at_risk: number;
    overdue: number;
  };
  tasks_due: DayTask[];
  appointments: DayTask[];
  visits_planned: PlannedVisit[];
  form_steps: FormStep[];
  overdue: DayTask[];
  at_risk: DayTask[];
}

/** One outlet on today's round (TodaysRound::row on the server). */
export interface RoundOutlet {
  lead_id: number;
  name: string;
  customer: boolean;
  area: { id: number; label: string } | null;
  /** The follow-up date the last visit report set ("2026-12-02"). */
  due_date: string;
  /** "2 Dec". */
  due_label: string;
  overdue: boolean;
  /** The last visit report's follow-up plan, on one line; null when it has none. */
  plan: string | null;
  last_order: string | null;
  last_order_label: string | null;
  /** A visit report was filed for it today. */
  visited: boolean;
  /** The top product suggestion with its first reason; null when visited, past the first 12, or it has none. */
  idea: { name: string; reason: string | null } | null;
}

/**
 * The rep's outlets whose last visit report (filed before today) set a
 * follow-up on or before today: still to visit first, the longest overdue at
 * the top, visited ones last. The web dashboard shows the same list.
 */
export interface TodaysRound {
  outlets: RoundOutlet[];
  total: number;
  visited: number;
  /** The soonest follow-up after today, for an empty round. */
  next: { lead_id: number; name: string; date: string; date_label: string } | null;
  has_reports: boolean;
}

export interface HomeSummary {
  listOfPermissions: Abilities;
  today: DayAtAGlance;
  /** Null for someone who sees everyone's records, and from a server older than the round. */
  round: TodaysRound | null;
}

export const homeKey = ['home'] as const;

export async function fetchHome(): Promise<HomeSummary> {
  const body = await api.get<HomeSummary>('home');
  return { listOfPermissions: body.listOfPermissions, today: body.today, round: body.round ?? null };
}
