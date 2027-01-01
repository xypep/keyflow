import { beforeEach, describe, expect, it } from 'vitest'
import { getActionMeta, type ActionType } from '../models/action'
import { flattenActions } from '../models/actionInfo'
import { useMacroStore } from '../store/macroStore'
import { addImportedMacros, readImportFile } from './importFile'
import { createFromTemplate, templates } from './templateService'

const { getState, setState } = useMacroStore
// jsdom has files without text()
const textFile = (name: string, text: string) => ({ name, text: async () => text }) as File

beforeEach(() => setState({ macros: [], groups: [{ id: 'g', name: 'G', expanded: true }] }))

describe('import', () => {
  const action = { id: 'a', type: 'comment', params: {} }

  it('adds macros disabled, into a new group or a given one', () => {
    const one = { name: 'One', actions: [action], triggers: [], variables: [] }
    const [first] = addImportedMacros([one], { name: 'New' })
    const [second] = addImportedMacros([one], { id: 'g' })
    const byId = (id: string) => getState().macros.find((m) => m.id === id)!
    expect(byId(first)).toMatchObject({ name: 'One', enabled: false, actions: [action] })
    expect(getState().groups.find((g) => g.id === byId(first).groupId)?.name).toBe('New')
    expect(byId(second).groupId).toBe('g')
  })

  it('recognises the kind of file by its ending, and keeps the choice for .txt', async () => {
    const source = async (name: string, chosen: 'v1' | 'pa' | 'keyflow') => (await readImportFile(textFile(name, 'x'), chosen)).source
    expect(await source('a.kmmacros', 'v1')).toBe('km')
    expect(await source('a.robin', 'v1')).toBe('pa')
    expect([await source('a.txt', 'v1'), await source('a.txt', 'pa')]).toEqual(['v1', 'pa'])
  })

  it('reports a file that is not what it seems to be', async () => {
    const { macros, errors } = await readImportFile(new File(['no zip'], 'a.keyflow'), 'keyflow')
    expect(macros).toEqual([])
    expect(errors).not.toEqual([])
  })
})

describe('templates', () => {
  it('know every action and every setting they use', () => {
    for (const template of templates) {
      for (const { type, params } of flattenActions(template.actions)) {
        const known = getActionMeta(type as ActionType)?.defaultParams
        expect(known, `${template.name}: ${type}`).toBeDefined()
        if (type === 'ask_ai') expect(Object.keys(params).sort()).toEqual(Object.keys(known!).sort())
      }
    }
    expect(templates.filter((t) => t.actions.some((a) => a.type === 'ask_ai'))).not.toEqual([])
  })

  it('can be used twice without sharing ids', () => {
    const template = templates[0]
    const ids = [createFromTemplate(template, 'g'), createFromTemplate(template, 'g')]
    const [one, two] = ids.map((id) => getState().macros.find((m) => m.id === id)!)
    expect(one).toMatchObject({ name: template.name, enabled: false })
    expect(one.actions[0].id).not.toBe(two.actions[0].id)
    expect(one.triggers.map((t) => t.type)).toEqual(template.triggers.map((t) => t.type))
  })
})
