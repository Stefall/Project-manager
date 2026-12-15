<script setup>
import PoleTags from '@/components/PoleTags.vue'
import { computed, ref } from 'vue'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { formatDate } from '@/components/useTaskStats'
import StatusBadge from '@/design-system/components/StatusBadge.vue'
import MilestoneActions from './MilestoneActions.vue'

const props = defineProps({ deliverable: { type: Object, required: true }, canUp: Boolean, canDown: Boolean, moving: Boolean })
defineEmits(['move'])
// Description du livrable : deux lignes sur la carte, le reste sur demande.
const description = computed(() => (props.deliverable.description || '').trim())
const longDescription = computed(() => description.value.length > 160 || description.value.split('\n').length > 2)
const showAll = ref(false)
const data = useDataStore()
const ui = useUiStore()

const tasks = computed(() => data.tasksOfDeliverable(props.deliverable.id))
const done = computed(() => tasks.value.filter((t) => t.status === 'Terminé').length)
const percent = computed(() => (tasks.value.length ? Math.round((done.value / tasks.value.length) * 100) : 0))
// Toutes les tâches sont visibles : ouvertes d'abord (bloquées et en attente en tête), terminées à la fin, grisées.
const ORDER = ['Bloqué', 'Validation Eureden', 'Attente infos Eureden', 'En attente', 'En cours', 'À faire']
const open = computed(() => tasks.value.filter((t) => t.status !== 'Terminé').sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status)))
const closed = computed(() => tasks.value.filter((t) => t.status === 'Terminé'))
const visible = computed(() => [...open.value, ...closed.value])

// Libellé d'un lien de ressource : son nom s'il en a un, sinon le domaine de l'adresse.
function linkLabel(l) {
  if (l.label) return l.label
  try { return new URL(l.url).hostname.replace(/^www\./, '') } catch { return l.url }
}
// État général de la tâche : la première ligne de « Notes et commentaires ».
const firstLine = (note) => (note || '').trim().split('\n')[0].trim()
const usable = (links) => (links || []).filter((l) => l?.url)

async function changeStatus(task, status) {
  try {
    await data.updateTask(task, { status })
  } catch (e) {
    ui.toast(e.isConflict ? 'Cette tâche vient d\'être modifiée par quelqu\'un d\'autre : la version à jour est affichée.' : e.message, 'error')
  }
}
</script>

<template>
  <article class="deliverable">
    <header class="deliverable__header">
      <div>
        <h3>{{ deliverable.name }}</h3>
        <p class="deliverable__meta">
          {{ done }}/{{ tasks.length }} tâche(s) terminée(s)
          <template v-if="deliverable.dueDate"> · échéance {{ formatDate(deliverable.dueDate) }}</template>
        </p>
      </div>
      <div class="deliverable__actions">
        <button v-if="canUp || canDown" type="button" class="order" :disabled="!canUp || moving" :aria-label="`Monter ${deliverable.name}`" title="Monter" @click="$emit('move', -1)">↑</button>
        <button v-if="canUp || canDown" type="button" class="order" :disabled="!canDown || moving" :aria-label="`Descendre ${deliverable.name}`" title="Descendre" @click="$emit('move', 1)">↓</button>
        <button type="button" class="link" @click="ui.openEditor('deliverable', deliverable.id)">Modifier</button>
      </div>
    </header>

    <div v-if="description" class="description">
      <p class="description__text" :class="{ 'description__text--clamped': longDescription && !showAll }">{{ description }}</p>
      <button v-if="longDescription" type="button" class="description__toggle" :aria-expanded="showAll" @click="showAll = !showAll">{{ showAll ? 'Voir moins' : 'Voir plus' }}</button>
    </div>

    <ul v-if="usable(deliverable.links).length" class="resources" aria-label="Ressources du livrable">
      <li v-for="l in usable(deliverable.links)" :key="l.url">
        <a :href="l.url" target="_blank" rel="noopener" class="resource" :title="l.url">🔗 {{ linkLabel(l) }}</a>
      </li>
    </ul>

    <div class="progress" role="img" :aria-label="`Avancement ${percent} %`"><span :style="{ width: `${percent}%` }" /></div>

    <!-- La note de reprise demande de confirmer la validation : elle disparaît une fois le livrable validé. -->
    <p v-if="deliverable.importNote && !deliverable.validatedAt" class="deliverable__note">{{ deliverable.importNote }}</p>
    <MilestoneActions :deliverable="deliverable" />

    <ul class="deliverable__tasks">
      <li v-for="t in visible" :key="t.id" :class="{ pending: t.pending, done: t.status === 'Terminé' }">
        <label class="sr-only" :for="`ds-${t.id}`">Statut de {{ t.title }}</label>
        <select :id="`ds-${t.id}`" class="status-select" :value="t.status" :disabled="t.pending" @change="changeStatus(t, $event.target.value)">
          <option v-for="st in data.settings.statuses" :key="st.id">{{ st.id }}</option>
        </select>
        <StatusBadge :status="t.status" class="badge" />
        <div class="task">
          <button type="button" class="task__title" :disabled="t.pending" :title="'Modifier la tâche'" @click="ui.openEditor('task', t.id)">{{ t.title }}</button>
          <span v-if="firstLine(t.note)" class="task__note" :title="t.note">{{ firstLine(t.note) }}</span>
        </div>
        <span v-if="usable(t.links).length" class="resources resources--task">
          <a v-for="l in usable(t.links)" :key="l.url" :href="l.url" target="_blank" rel="noopener" class="resource" :title="l.url" :aria-label="`Ouvrir ${linkLabel(l)} (ressource de ${t.title})`">🔗 {{ linkLabel(l) }}</a>
        </span>
        <PoleTags :poles="t.poles || []" class="deliverable__poles" />
        <span class="deliverable__date">{{ t.deadline ? formatDate(t.deadline) : t.deadlineText }}</span>
      </li>
      <li v-if="!tasks.length" class="muted">Aucune tâche pour ce livrable.</li>
    </ul>
    <div class="deliverable__footer">
      <button type="button" class="link" @click="ui.openQuickAdd({ projectId: deliverable.projectId, deliverableId: deliverable.id })">+ Ajouter une tâche</button>
    </div>
  </article>
</template>

<style scoped lang="scss">
.deliverable {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-6);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);

  &__actions { display: flex; align-items: flex-start; gap: var(--space-2); flex: none; }
  &__header { display: flex; justify-content: space-between; gap: var(--space-4); h3 { font-size: var(--text-md); } }
  &__meta { margin: var(--space-1) 0 0; font-size: var(--text-xs); color: var(--ink-muted); }
  &__note { margin: 0; font-size: var(--text-xs); color: var(--status-waiting); }
  &__footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-3); }
  &__tasks {
    list-style: none; margin: 0; padding: 0; display: grid; font-size: var(--text-sm);
    li { position: relative; display: flex; align-items: center; gap: var(--space-3); padding: var(--space-1) var(--space-2); border-radius: var(--radius-sm); min-width: 0; &:hover { background: var(--surface-sunken); } }
    li.pending { opacity: 0.6; }
    li.done .task__title { color: var(--ink-muted); text-decoration: line-through; }
    :deep(.deliverable__poles) { flex: 0 0 auto; }
    @include below($bp-tablet) { li { flex-wrap: wrap; } :deep(.deliverable__poles) { order: 5; flex-basis: 100%; } }
    .task { flex: 1 1 auto; min-width: 0; display: grid; padding: var(--space-1) 0; }
    .task__title { min-width: 0; border: 0; background: none; padding: 0; text-align: left; cursor: pointer; font: inherit; color: inherit; &:hover { text-decoration: underline; } }
    .task__note { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--text-xs); color: var(--ink-muted); }
  }
  &__date { margin-left: auto; color: var(--ink-muted); font-size: var(--text-xs); white-space: nowrap; }
}
.description {
  display: grid; justify-items: start; gap: var(--space-1);
  &__text { margin: 0; font-size: var(--text-sm); color: var(--ink-muted); white-space: pre-line; }
  &__text--clamped { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  &__toggle { border: 0; background: none; padding: 0; font-size: var(--text-xs); color: var(--ink-muted); text-decoration: underline; cursor: pointer; }
}
.resources {
  list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: var(--space-2);
  &--task { flex: 0 1 auto; min-width: 0; gap: var(--space-1); @include below($bp-tablet) { order: 4; flex-basis: 100%; } }
}
.resource {
  display: inline-block; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding: 2px var(--space-2); border: 1px solid var(--line); border-radius: var(--radius-pill);
  font-size: var(--text-xs); color: inherit; text-decoration: none; background: var(--surface);
  &:hover { text-decoration: underline; background: var(--surface-sunken); }
  &:focus-visible { @include focus-ring; }
}
.order {
  width: 26px; height: 26px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface);
  font-size: var(--text-sm); line-height: 1; cursor: pointer; color: inherit;
  &:hover:not(:disabled) { background: var(--surface-sunken); }
  &:disabled { opacity: 0.35; cursor: default; }
  &:focus-visible { @include focus-ring; }
}
.progress { height: 4px; background: var(--surface-sunken); border-radius: var(--radius-pill); overflow: hidden; span { display: block; height: 100%; background: var(--ink); } }
// Le badge de statut est un sélecteur : le vrai <select> transparent est posé dessus et reçoit le clic.
.status-select { position: absolute; left: var(--space-2); width: 184px; height: 28px; opacity: 0; cursor: pointer; }
.status-select:focus-visible + .badge { @include focus-ring; }
.badge { flex: none; width: 184px; justify-content: flex-start; pointer-events: none; &::after { content: '▾'; margin-left: auto; } }
.muted { color: var(--ink-muted); }
.link { border: 0; background: none; padding: 0; font-size: var(--text-sm); text-decoration: underline; cursor: pointer; }
</style>
