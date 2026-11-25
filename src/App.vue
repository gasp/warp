<script setup lang="ts">
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
  type Component
} from 'vue'
import Menu, { type MenuItem } from './components/Menu.vue'
import Music from './components/Music.vue'
import Placements from './components/Placements.vue'
import Tracker from './components/Tracker.vue'
import ArpConfigure from './experiences/arp/Configure.vue'
import ArpRun from './experiences/arp/Run.vue'
import HulaConfigure from './experiences/hula/Configure.vue'
import HulaRun from './experiences/hula/Run.vue'
import SkeletonConfigure from './experiences/skeleton/Configure.vue'
import SkeletonRun from './experiences/skeleton/Run.vue'
import UnicycleConfigure from './experiences/unicycle/Configure.vue'
import UnicycleRun from './experiences/unicycle/Run.vue'

type Experience = {
  id: string
  label: string
  /** On its own canvas, with the mouse: no camera, music or projection. */
  configure: Component
  /** The saved settings, played with live input through the placements. */
  run: Component
}

const EXPERIENCES: Experience[] = [
  { id: 'arp', label: 'Arp', configure: ArpConfigure, run: ArpRun },
  {
    id: 'skeleton',
    label: 'Skeleton',
    configure: SkeletonConfigure,
    run: SkeletonRun
  },
  { id: 'hula', label: 'Hula hoop', configure: HulaConfigure, run: HulaRun },
  {
    id: 'unicycle',
    label: 'Unicycle',
    configure: UnicycleConfigure,
    run: UnicycleRun
  }
]

const MODES = [
  { id: 'configure', label: 'Configure' },
  { id: 'run', label: 'Run' }
] as const
type Mode = (typeof MODES)[number]['id']

const SETTINGS = [
  { id: 'music', label: 'Music' },
  { id: 'tracker', label: 'Camera' },
  { id: 'placements', label: 'Placements' }
] as const
type SettingId = (typeof SETTINGS)[number]['id']

type ExperienceView = { kind: 'experience'; experience: Experience; mode: Mode }
type View = ExperienceView | { kind: 'setting'; id: SettingId }

const DEFAULT_VIEW: ExperienceView = {
  kind: 'experience',
  experience: EXPERIENCES[0],
  mode: 'configure'
}

const experienceHash = ({ experience, mode }: ExperienceView) =>
  `experience/${experience.id}/${mode}`

function viewFromHash(): View {
  const hash = location.hash.slice(1)
  const setting = SETTINGS.find(s => s.id === hash)
  if (setting) return { kind: 'setting', id: setting.id }
  const [, id, mode] =
    /^experience\/([\w-]+)\/(configure|run)$/.exec(hash) ?? []
  const experience = EXPERIENCES.find(e => e.id === id)
  if (!experience) return DEFAULT_VIEW
  return { kind: 'experience', experience, mode: mode as Mode }
}

// Shallow, as views hold components, which must not be made reactive.
const view = shallowRef<View>(viewFromHash())
// The settings views keep the menu on the experience shown last.
const lastExperience = shallowRef<ExperienceView>(DEFAULT_VIEW)
watch(
  view,
  shown => {
    if (shown.kind === 'experience') lastExperience.value = shown
  },
  { immediate: true }
)

const active = computed(() =>
  view.value.kind === 'setting' ? view.value.id : experienceHash(view.value)
)

const menu = computed((): MenuItem[] => {
  const { experience, mode } = lastExperience.value
  return [
    {
      label: experience.label,
      items: EXPERIENCES.map(e => ({
        id: experienceHash({ kind: 'experience', experience: e, mode }),
        label: e.label
      }))
    },
    ...MODES.map(m => ({
      id: experienceHash({ kind: 'experience', experience, mode: m.id }),
      label: m.label
    })),
    { label: 'Settings', items: SETTINGS }
  ]
})

const fullscreen = ref(document.fullscreenElement !== null)

function onHashChange() {
  view.value = viewFromHash()
}

function onFullscreenChange() {
  fullscreen.value = document.fullscreenElement !== null
}

function toggleFullscreen() {
  const request = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen()
  request.catch(error => console.warn('fullscreen:', error))
}

function onKeydown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
  if (event.key.toLowerCase() === 'f') toggleFullscreen()
}

onMounted(() => {
  window.addEventListener('hashchange', onHashChange)
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
})

onUnmounted(() => {
  window.removeEventListener('hashchange', onHashChange)
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
})
</script>

<template>
  <!-- Hidden in fullscreen, which is how the projector output is shown. -->
  <Menu v-if="!fullscreen" :items="menu" :active="active">
    <button type="button" @click="toggleFullscreen">fullscreen (f)</button>
  </Menu>

  <!-- Only the shown view is mounted. Leaving a view unmounts it, which releases
       its camera, model, audio and draw loop: no view sees another's data. -->
  <template v-if="view.kind === 'experience'">
    <section v-if="view.mode === 'configure'" class="panel">
      <component :is="view.experience.configure" :key="active" />
    </section>
    <component :is="view.experience.run" v-else :key="active" />
  </template>

  <section v-if="active === 'music'" class="panel">
    <Music />
  </section>

  <section v-if="active === 'tracker'" class="panel">
    <Tracker />
  </section>

  <Placements v-if="active === 'placements'" />
</template>

<style scoped>
.panel {
  padding-top: 48px;
}
</style>
