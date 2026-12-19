// The replay scenarios as plain data (no node imports), so the browser sandbox can read `basedOn`.
export interface Scenario {
  name: string;
  /** User request. */
  prompt: string;
  /** Patch scenario: the request is sent together with the program recorded for this scenario (SPEC 5.6). */
  basedOn?: string;
}

export const SCENARIOS: Scenario[] = [
  { name: 'q4-revenue', prompt: 'Q4 revenue breakdown with a forecast and a scenario calculator. Include KPI cards (total revenue, growth, margin), a monthly revenue chart, a regional table, and a calculator: sliders for price change and customer growth, a Select for the scenario, and a result computed with $variables and @-functions. Show each slider\'s current value as text next to it (like "Price change: 0%"), and add a Reset button that restores the sliders and the Select to their defaults with @Reset. No @ToAssistant in this scenario.' },
  { name: 'q4-revenue-weekly', basedOn: 'q4-revenue', prompt: 'Change the monthly revenue chart to show revenue by week. Keep everything else as it is.' },
  { name: 'signup', prompt: 'A registration form: name, email, password, a country Select, a terms-accepted switch (SwitchItem), and a Sign up button that sends the form to the assistant.' },
  { name: 'support-dashboard', prompt: 'A customer support dashboard: KPI cards (open tickets, average first response, CSAT), tickets by priority as a chart, and a table of the 8 newest tickets with status Tags.' },
  { name: 'trip-plan', prompt: 'A 3-day trip plan for Lisbon: a header with dates, one Card per day with a Steps list of activities and times, a budget breakdown, and a packing checklist.' },
  { name: 'settings', prompt: 'A settings screen with Tabs (Profile, Notifications, Privacy): Inputs for the profile, switches (SwitchGroup) for notifications, a theme Select, a volume Slider, and Save and Cancel buttons.' },
  { name: 'table', prompt: 'A table of 15 employees (name, department, role, salary, start date) with a header, a short summary line above it and a Tag for the department.' },
  { name: 'charts-heavy', prompt: 'A product analytics page with six charts: line (daily active users), bar (revenue by plan), pie (traffic sources), radar (feature usage), area (signups) and scatter (session length vs. purchases), each in its own Card with a CardHeader.' },
];
