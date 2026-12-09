import { PARAMS, type Param, type ParamGroup } from './params.ts'

/** The element with this id. Throws when the markup does not have it. */
export function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) {
    throw new Error(`Missing element #${id}`)
  }
  return element as T
}

export function controlFor(param: Param): HTMLInputElement | HTMLSelectElement {
  return byId(`param-${param.key}`)
}

function formatNumber(value: number): string {
  return String(Number(value.toFixed(2)))
}

/** Add a labeled control for each setting to the container of its group. */
export function renderParamControls(groups: Record<ParamGroup, HTMLElement>): void {
  for (const param of PARAMS) {
    const id = `param-${param.key}`
    const field = document.createElement('div')
    field.className = param.kind === 'toggle' ? 'field toggle' : 'field'

    const label = document.createElement('label')
    label.htmlFor = id
    label.textContent = param.label

    let control: HTMLInputElement | HTMLSelectElement
    if (param.kind === 'choice') {
      const select = document.createElement('select')
      for (const option of param.options) {
        select.add(new Option(option.label, option.value))
      }
      control = select
    } else {
      const input = document.createElement('input')
      if (param.kind === 'toggle') {
        input.type = 'checkbox'
      } else {
        input.type = param.slider ? 'range' : 'number'
        input.min = String(param.min)
        input.max = String(param.max)
        input.step = String(param.step)
        if (param.slider) {
          const output = document.createElement('output')
          output.id = `${id}-value`
          output.htmlFor.add(id)
          label.append(' ', output)
        }
      }
      control = input
    }
    control.id = id

    if (param.kind === 'toggle') {
      field.append(control, label)
    } else {
      field.append(label, control)
    }
    if (param.hint) {
      const hint = document.createElement('p')
      hint.className = 'hint'
      hint.id = `${id}-hint`
      hint.textContent = param.hint
      control.setAttribute('aria-describedby', hint.id)
      field.append(hint)
    }
    groups[param.group].append(field)
  }
}

/** Show a value in the control of a setting (and in its value label for a slider). */
export function showValue(param: Param, value: number | boolean | string): void {
  const control = controlFor(param)
  if (param.kind === 'toggle' && control instanceof HTMLInputElement) {
    control.checked = Boolean(value)
    return
  }
  control.value = typeof value === 'number' ? formatNumber(value) : String(value)
  if (param.kind === 'number' && param.slider) {
    byId<HTMLOutputElement>(`${control.id}-value`).textContent = formatNumber(Number(value))
  }
}

/** The raw value of the control of a setting. */
export function readControl(param: Param): unknown {
  const control = controlFor(param)
  if (param.kind === 'toggle' && control instanceof HTMLInputElement) {
    return control.checked
  }
  return control.value
}
