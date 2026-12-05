import { h, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { workspaceIcon } from './workspaceNavigation.js'

// In-flow disclosure: it never covers controls or needs a floating-panel dependency.
export default {
  name: 'FeatureHelp',
  props: { helpId: { type: String, required: true }, title: { type: String, required: true },
    headingId: String, label: String, level: { type: String, default: 'h2' } },
  setup(props, { slots }) {
    const opened = ref(false)
    const root = ref(null)
    const button = ref(null)
    const closeOutside = event => { if (!root.value?.contains(event.target)) opened.value = false }
    watch(opened, value => {
      document[value ? 'addEventListener' : 'removeEventListener']('pointerdown', closeOutside)
    }, { flush: 'sync' })
    onBeforeUnmount(() => document.removeEventListener('pointerdown', closeOutside))
    return () => h('div', { ref: root, class: 'feature-help', 'data-feature-help': props.helpId,
      onFocusout: event => { if (event.relatedTarget && !root.value?.contains(event.relatedTarget)) opened.value = false },
      onKeydown: event => {
        if (event.key === 'Escape' && opened.value) {
          event.preventDefault(); event.stopPropagation(); opened.value = false
          nextTick(() => button.value?.focus({ preventScroll: true }))
        }
      } }, [
      h('div', { class: 'feature-help-heading' }, [
        h(props.level, { id: props.headingId }, props.title),
        h('button', { ref: button, type: 'button', class: 'feature-info-toggle',
          'aria-label': `About ${props.label || props.title}`, title: `About ${props.label || props.title}`,
          'aria-expanded': String(opened.value), 'aria-controls': `feature-help-${props.helpId}`,
          onClick: () => { opened.value = !opened.value } }, [workspaceIcon('info')]),
      ]),
      opened.value ? h('div', { class: 'feature-help-content', id: `feature-help-${props.helpId}`,
        role: 'region', 'aria-label': `${props.label || props.title} information` }, slots.default?.()) : null,
    ])
  },
}
