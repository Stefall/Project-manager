// Bilan mensuel reconstitué à partir de l'historique (onglet EVENTS), puis figé tel quel dans REPORTS.
// Une tâche terminée, un livrable validé, livré ou publié sont trois faits distincts, chacun daté.

import { poleInfo } from './poles.js'

const DONE = 'Terminé'
const OPEN_ORDER = ['Bloqué', 'Validation Eureden', 'Attente infos Eureden', 'En attente', 'En cours', 'À faire']

const MILESTONES = [
  { key: 'validated', type: 'deliverable.validated', field: 'validatedAt', legacy: 'validation', label: 'Livrables validés' },
  { key: 'delivered', type: 'deliverable.delivered', field: 'deliveredAt', label: 'Livrables livrés' },
  { key: 'published', type: 'deliverable.published', field: 'publishedAt', label: 'Livrables publiés' },
]
export const MILESTONE_LABELS = Object.fromEntries(MILESTONES.map((m) => [m.key, m.label]))

const day = (iso) => (iso || '').slice(0, 10)
const inMonth = (iso, month) => Boolean(iso) && iso.startsWith(month)

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7)
}

/** Libellés lisibles des types d'événements, y compris ceux de l'ancien outil. */
export const EVENT_LABELS = {
  'task.created': 'Tâche créée',
  'task.updated': 'Tâche modifiée',
  'task.status_changed': 'Statut modifié',
  'task.completed': 'Tâche terminée',
  'task.archived': 'Tâche archivée',
  'deliverable.created': 'Livrable créé',
  'deliverable.updated': 'Livrable modifié',
  'deliverable.archived': 'Livrable archivé',
  'deliverable.validated': 'Livrable validé',
  'deliverable.delivered': 'Livrable livré',
  'deliverable.published': 'Livrable publié',
  'deliverable.validated.cancelled': 'Validation annulée',
  'deliverable.delivered.cancelled': 'Livraison annulée',
  'deliverable.published.cancelled': 'Publication annulée',
  'project.updated': 'Projet modifié',
  'project.situation_updated': 'Situation mise à jour',
  'project.created': 'Projet créé',
  'project.archived': 'Projet archivé',
  'project.restored': 'Projet restauré',
  'task.restored': 'Tâche restaurée',
  'deliverable.restored': 'Livrable restauré',
  'report.frozen': 'Bilan figé',
  'report.published': 'Bilan publié pour le client',
  'user.created': 'Compte autorisé',
  'user.updated': 'Compte modifié',
  'client.created': 'Client créé',
  'client.updated': 'Client modifié',
  'client.archived': 'Client archivé',
  'client.restored': 'Client restauré',
  'settings.updated': 'Paramètres modifiés',
  'project.team_updated': 'Équipe modifiée',
  'person.created': 'Personne ajoutée',
  'person.updated': 'Annuaire modifié',
  'person.archived': 'Personne archivée',
  'person.restored': 'Personne restaurée',
  validation: 'Validation (ancien outil)',
  modification: 'Modification (ancien outil)',
  archive: 'Archivage (ancien outil)',
}

/** Événements d'un mois, du plus récent au plus ancien, éventuellement limités à un projet. */
export function eventsOf(events, { month, projectId = '' }) {
  return events
    .filter((e) => inMonth(e.date, month) && (!projectId || e.projectId === projectId))
    .sort((a, b) => b.date.localeCompare(a.date))
}

/**
 * Jalons de livrables atteints dans le mois. Sources, dans l'ordre :
 * événements du nouvel outil (date effective, sauf s'ils ont été annulés ensuite),
 * événements « validation » de l'ancien outil, puis date enregistrée sur le livrable (import).
 */
function milestonesOf(m, { month, events, deliverables }) {
  const byId = Object.fromEntries(deliverables.map((d) => [d.id, d]))
  const byName = (projectId, name) => deliverables.find((d) => d.projectId === projectId && d.name === name)
  const found = new Map()
  const add = (deliverable, date, source) => {
    if (!deliverable || found.has(deliverable.id) || !inMonth(date, month)) return
    found.set(deliverable.id, { id: deliverable.id, name: deliverable.name, projectId: deliverable.projectId, date: day(date), source })
  }
  const cancelled = new Set(events.filter((e) => e.type === `${m.type}.cancelled`).map((e) => `${e.deliverableId}|${day(e.effectiveDate)}`))
  for (const e of events) {
    if (e.type === m.type && !cancelled.has(`${e.deliverableId}|${day(e.effectiveDate)}`)) add(byId[e.deliverableId], e.effectiveDate || e.date, 'historique')
    if (m.legacy && e.type === m.legacy) {
      // Un jalon de l'ancien outil annulé depuis le nouvel outil (même livrable, même date) ne compte plus.
      const d = byName(e.projectId, e.deliverable)
      if (d && !cancelled.has(`${d.id}|${day(e.date)}`)) add(d, e.date, 'ancien outil')
    }
  }
  // Un jalon annulé par la suite ne figure plus sur le livrable : seule la date actuelle compte ici.
  for (const d of deliverables) if (d[m.field]) add(d, d[m.field], 'fiche livrable')
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name))
}

function completedTasksOf({ month, events, tasks }) {
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]))
  const found = new Map()
  const add = (id, date) => {
    const t = byId[id]
    if (!t || found.has(id) || !inMonth(date, month)) return
    found.set(id, { id, title: t.title, projectId: t.projectId, deliverable: t.deliverable || '', date: day(date), reopened: t.status !== DONE })
  }
  for (const e of events) if (e.type === 'task.completed') add(e.entity, e.date)
  for (const t of tasks) if (t.completedAt) add(t.id, t.completedAt)
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * Bilan par livrable : chaque livrable actif dans le mois (jalon atteint ou tâche terminée),
 * avec ses jalons du mois et ses tâches terminées. Les tâches terminées sans date connue
 * (ancien outil) sont listées sous leur livrable, sans date, sans être comptées dans le mois.
 */
function byDeliverableOf({ milestones, completed, deliverables, tasks, events }) {
  const dated = new Set(events.filter((e) => e.type === 'task.completed').map((e) => e.entity))
  const deliverableOf = (t) => t.deliverableId || deliverables.find((d) => d.projectId === t.projectId && d.name === t.deliverable)?.id || ''
  const groups = new Map()
  const group = (id) => {
    if (!groups.has(id)) {
      const d = deliverables.find((x) => x.id === id)
      const own = tasks.filter((t) => deliverableOf(t) === id)
      groups.set(id, {
        id, name: d?.name ?? '', projectId: d?.projectId ?? own[0]?.projectId ?? '',
        done: own.filter((t) => t.status === DONE).length, total: own.length, milestones: [], tasks: [],
      })
    }
    return groups.get(id)
  }
  for (const [key, list] of Object.entries(milestones)) for (const m of list) group(m.id).milestones.push({ key, date: m.date })
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]))
  for (const c of completed) group(deliverableOf(byId[c.id])).tasks.push({ id: c.id, title: c.title, date: c.date, reopened: c.reopened })
  for (const g of groups.values()) {
    if (!g.id) continue
    for (const t of tasks) if (deliverableOf(t) === g.id && t.status === DONE && !t.completedAt && !dated.has(t.id)) g.tasks.push({ id: t.id, title: t.title, date: '', reopened: false })
  }
  const order = (g) => (g.id ? deliverables.findIndex((d) => d.id === g.id) : Infinity)
  return [...groups.values()].sort((a, b) => order(a) - order(b))
}

/** Tâches terminées sans aucune date de fin connue (reprises de l'ancien outil) : rangées dans aucun mois. */
function undatedCompletedOf({ events, tasks }) {
  const dated = new Set(events.filter((e) => e.type === 'task.completed').map((e) => e.entity))
  return tasks.filter((t) => t.status === DONE && !t.completedAt && !dated.has(t.id)).length
}

/**
 * Contenu complet d'un bilan, autonome : il ne référence rien qui pourrait changer ensuite,
 * de sorte qu'une version figée se relit à l'identique.
 */
/** Tâches non terminées regroupées par livrable (hors livrable en dernier), avec pôles résolus pour rester lisibles une fois figées. */
function openByDeliverableOf({ open, deliverables, poles }) {
  const deliverableOf = (t) => t.deliverableId || deliverables.find((d) => d.projectId === t.projectId && d.name === t.deliverable)?.id || ''
  const groups = new Map()
  for (const t of open) {
    const id = deliverableOf(t)
    if (!groups.has(id)) {
      const d = deliverables.find((x) => x.id === id)
      groups.set(id, { id, name: d?.name ?? '', projectId: d?.projectId ?? t.projectId, tasks: [] })
    }
    groups.get(id).tasks.push({
      id: t.id, title: t.title, status: t.status, note: t.note || '', deadline: t.deadline || '',
      poles: (t.poles ?? []).map((p) => poleInfo(p, poles)),
    })
  }
  const rank = (s) => (OPEN_ORDER.indexOf(s) + 5) % 5
  for (const g of groups.values()) g.tasks.sort((a, b) => rank(a.status) - rank(b.status))
  const order = (g) => (g.id ? deliverables.findIndex((d) => d.id === g.id) : Infinity)
  return [...groups.values()].sort((a, b) => order(a) - order(b))
}

export function buildReport({ month, projectId = '', projects, deliverables, tasks, events, poles = [], generatedAt = new Date().toISOString() }) {
  const scope = projects.filter((p) => !p.archived && (!projectId || p.id === projectId))
  const ids = new Set(scope.map((p) => p.id))
  const scoped = (list) => list.filter((x) => ids.has(x.projectId))
  const monthEvents = eventsOf(scoped(events), { month })
  const scopeDeliverables = scoped(deliverables)
  const scopeTasks = scoped(tasks)
  const nextMonth = shiftMonth(month, 1)
  const open = scopeTasks.filter((t) => t.status !== DONE)
  const milestones = Object.fromEntries(MILESTONES.map((m) => [m.key, milestonesOf(m, { month, events: scoped(events), deliverables: scopeDeliverables })]))
  const completedTasks = completedTasksOf({ month, events: scoped(events), tasks: scopeTasks })
  const light = (t) => ({ id: t.id, title: t.title, projectId: t.projectId, deliverable: t.deliverable || '', note: t.note || '' })

  return {
    month,
    projectId,
    generatedAt,
    projects: scope.map((p) => ({
      id: p.id, name: p.name, client: p.client || '', situation: p.situation || '',
      nextSteps: p.nextSteps ?? [], watchpoints: p.watchpoints ?? [],
    })),
    milestones,
    completedTasks,
    byDeliverable: byDeliverableOf({ milestones, completed: completedTasks, deliverables: scopeDeliverables, tasks: scopeTasks, events: scoped(events) }),
    undatedCompleted: undatedCompletedOf({ events: scoped(events), tasks: scopeTasks }),
    activity: {
      created: monthEvents.filter((e) => e.type === 'task.created').length,
      statusChanges: monthEvents.filter((e) => e.type === 'task.status_changed' || e.type === 'task.completed').length,
      total: monthEvents.length,
    },
    // Situation au moment de la génération : figée avec le bilan.
    snapshot: {
      blocked: open.filter((t) => t.status === 'Bloqué').map(light),
      waiting: open.filter((t) => t.status === 'En attente').map(light),
      validation: open.filter((t) => t.status === 'Validation Eureden').map(light),
      infos: open.filter((t) => t.status === 'Attente infos Eureden').map(light),
      inProgress: open.filter((t) => t.status === 'En cours').length,
      todo: open.filter((t) => t.status === 'À faire').length,
      done: scopeTasks.length - open.length,
      total: scopeTasks.length,
      byDeliverable: openByDeliverableOf({ open, deliverables: scopeDeliverables, poles }),
    },
    upcoming: open
      // Échéances à venir, de la date de génération à la fin du mois suivant.
      .filter((t) => t.deadline && t.deadline >= day(generatedAt) && t.deadline.slice(0, 7) <= nextMonth)
      .sort((a, b) => a.deadline.localeCompare(b.deadline))
      .map((t) => ({ ...light(t), deadline: t.deadline })),
    // Faits marquants du mois (les simples modifications restent dans l'historique), bornés pour tenir dans une cellule du Sheet.
    timeline: monthEvents
      .filter((e) => e.type !== 'task.updated' && e.type !== 'modification' && e.type !== 'report.frozen' && e.type !== 'report.published')
      .slice(0, 150)
      .map((e) => ({ date: e.date, type: e.type, description: (e.description || EVENT_LABELS[e.type] || e.type).split('\n')[0].slice(0, 160), author: e.author || '', projectId: e.projectId || '' })),
  }
}

/** Versions figées d'un mois et d'un périmètre, la plus récente d'abord. */
export function versionsOf(reports, { month, projectId = '' }) {
  return reports.filter((r) => r.month === month && (r.projectId || '') === projectId).sort((a, b) => (b.number || 0) - (a.number || 0))
}

/** Numéro de la prochaine version figée (« number » : « version » sert au contrôle des modifications concurrentes). */
export function nextNumber(reports, scope) {
  return (versionsOf(reports, scope)[0]?.number || 0) + 1
}
