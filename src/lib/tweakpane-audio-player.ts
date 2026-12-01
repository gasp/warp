// Port to Tweakpane 4 of https://github.com/brunoimbrizi/tweakpane-plugin-audio-player
// (MIT, Bruno Imbrizi), whose published version only supports Tweakpane 3.
import {
  BladeApi,
  ClassName,
  LabeledValueBladeController,
  SliderController,
  ValueMap,
  createPlugin,
  createValue,
  parseRecord,
  type BaseBladeParams,
  type BladePlugin,
  type LabelPropsObject,
  type TpPluginBundle,
  type Value,
  type ValueController,
  type View,
  type ViewProps
} from '@tweakpane/core'

export interface AudioPlayerBladeParams extends BaseBladeParams {
  view: 'audio-player'
  source: string
  label?: string
}

const className = ClassName('plyr')

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds)) seconds = 0
  const min = Math.floor(seconds / 60)
  const sec = Math.floor(seconds % 60)
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

class AudioPlayerView implements View {
  readonly element: HTMLElement
  readonly button: HTMLButtonElement
  readonly elapsed: HTMLElement

  constructor(doc: Document, slider: HTMLElement, viewProps: ViewProps) {
    this.element = doc.createElement('div')
    this.element.classList.add(className())
    viewProps.bindClassModifiers(this.element)

    const controls = doc.createElement('div')
    controls.classList.add(className('w'))
    this.element.appendChild(controls)

    this.button = doc.createElement('button')
    this.button.type = 'button'
    this.button.classList.add(className('b'))
    this.button.setAttribute('aria-label', 'play')
    controls.appendChild(this.button)

    const sliderWrap = doc.createElement('div')
    sliderWrap.classList.add(className('s'))
    sliderWrap.appendChild(slider)
    controls.appendChild(sliderWrap)

    this.elapsed = doc.createElement('div')
    this.elapsed.classList.add(className('t'))
    this.elapsed.textContent = formatTime(0)
    this.element.appendChild(this.elapsed)
  }
}

class AudioPlayerController
  implements ValueController<number, AudioPlayerView>
{
  readonly value: Value<number>
  readonly view: AudioPlayerView
  readonly viewProps: ViewProps
  readonly audio: HTMLAudioElement
  /** Set while the progress follows playback, so that is not taken for a seek. */
  private syncing = false

  constructor(doc: Document, source: string, viewProps: ViewProps) {
    this.viewProps = viewProps
    this.value = createValue(0)
    this.audio = doc.createElement('audio')
    this.audio.src = source

    const slider = new SliderController(doc, {
      props: ValueMap.fromObject({ keyScale: 1, max: 100, min: 0 }),
      value: this.value,
      viewProps
    })
    this.view = new AudioPlayerView(doc, slider.view.element, viewProps)

    this.view.button.addEventListener('click', () => {
      if (this.audio.paused) this.audio.play().catch(console.warn)
      else this.audio.pause()
    })
    this.value.emitter.on('change', ({ rawValue }) => {
      if (this.syncing || !Number.isFinite(this.audio.duration)) return
      this.audio.currentTime = (this.audio.duration * rawValue) / 100
    })

    const setPlaying = (playing: boolean) => {
      this.view.button.classList.toggle('pause', playing)
      this.view.button.setAttribute('aria-label', playing ? 'pause' : 'play')
    }
    this.audio.addEventListener('play', () => setPlaying(true))
    this.audio.addEventListener('pause', () => setPlaying(false))
    this.audio.addEventListener('ended', () => setPlaying(false))
    this.audio.addEventListener('timeupdate', () => {
      const { currentTime, duration } = this.audio
      this.syncing = true
      this.value.rawValue = duration ? (currentTime / duration) * 100 : 0
      this.syncing = false
      this.view.elapsed.textContent = formatTime(currentTime)
    })

    viewProps.handleDispose(() => {
      this.audio.pause()
      this.audio.removeAttribute('src')
      this.audio.load()
    })
  }
}

type Controller = LabeledValueBladeController<number, AudioPlayerController>

export class AudioPlayerApi extends BladeApi<Controller> {
  /** The `<audio>` element the blade plays. */
  get audio(): HTMLAudioElement {
    return this.controller.valueController.audio
  }

  get source(): string {
    return this.audio.src
  }

  set source(value: string) {
    this.audio.src = value
  }
}

const AudioPlayerBladePlugin = createPlugin<
  BladePlugin<AudioPlayerBladeParams>
>({
  id: 'blade-audio-player',
  type: 'blade',

  accept(params) {
    const result = parseRecord<AudioPlayerBladeParams>(params, p => ({
      view: p.required.constant('audio-player'),
      source: p.required.string,
      label: p.optional.string
    }))
    return result ? { params: result } : null
  },

  controller({ blade, document, params, viewProps }) {
    const valueController = new AudioPlayerController(
      document,
      params.source,
      viewProps
    )
    return new LabeledValueBladeController(document, {
      blade,
      props: ValueMap.fromObject<LabelPropsObject>({ label: params.label }),
      value: valueController.value,
      valueController
    })
  },

  api({ controller }) {
    if (!(controller instanceof LabeledValueBladeController)) return null
    if (!(controller.valueController instanceof AudioPlayerController)) {
      return null
    }
    return new AudioPlayerApi(controller as Controller)
  }
})

const css = `
.tp-plyrv { display: flex; align-items: center; }
.tp-plyrv_w { flex: 3; display: flex; align-items: center; }
.tp-plyrv_b {
  flex: none; width: 12px; height: 12px; margin: 0 6px; padding: 0;
  box-sizing: border-box; background: none; cursor: pointer;
  border-style: solid; border-width: 6px 0 6px 12px;
  border-color: transparent transparent transparent var(--in-fg);
}
.tp-plyrv_b.pause { border-style: double; border-width: 0 0 0 10px; }
.tp-plyrv_s { flex: 1; min-width: 0; }
.tp-plyrv_s .tp-sldv_k::after { display: none; }
.tp-plyrv_s .tp-sldv_t { margin: 0; }
.tp-plyrv_t {
  flex: 1; box-sizing: border-box; color: var(--lbl-fg);
  height: var(--cnt-usz); line-height: var(--cnt-usz);
  padding: 0 4px; text-align: right;
}
`

export const AudioPlayerPluginBundle: TpPluginBundle = {
  id: 'audio-player',
  plugins: [AudioPlayerBladePlugin],
  css
}
