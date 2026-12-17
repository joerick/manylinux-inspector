import type { Field } from './ImageReport'

interface Pin { reference: string; tag: string }
type Pins = Map<string, Map<string, Pin>>
export type Digests = Record<string, string[]>

export function parsePins(text: string, revision: string): Pins {
    const pins: Pins = new Map()
    let arch = ''
    const sections = new Set<string>()
    text.split(/\r?\n/).forEach((raw, i) => {
        const line = raw.trim()
        if (!line || /^[#;]/.test(line)) return
        const fail = (reason: string): never => {
            throw new Error(`pinned_docker_images.cfg at ${revision}, line ${i + 1}: ${reason}\n${raw}`)
        }
        const section = line.match(/^\[([\w-]+)\]$/)
        if (section) {
            arch = section[1]
            if (sections.has(arch)) fail('Duplicate architecture')
            sections.add(arch)
            return
        }
        if (arch.startsWith('pypy_') && !line.startsWith('[')) return
        if (!arch) fail('Expected an architecture section')
        const match = line.match(/^([\w-]+)\s*=\s*([\w./-]+@sha256:[a-f0-9]{64})\s*#\s*(\d{4}\.\d{2}\.\d{2}-\d+)$/)
        if (!match) return fail('Expected a digest pin with a date tag comment')
        const [, family, reference, tag] = match
        const members = pins.get(family) ?? new Map<string, Pin>()
        if (members.has(arch)) fail('Duplicate family pin')
        members.set(arch, { reference, tag })
        pins.set(family, members)
    })
    return pins
}

export interface Side {
    tag: string
    name?: string
    fields?: Field[]
}
type Lookup = (reference: string, tag: string, arch: string) => Promise<Required<Side> | undefined>
type Value = Field['value'] | undefined
export interface Group { archs: string[]; before: Value; after: Value }
interface Transition { archs: string[]; before?: Side; after?: Side }
export interface Column {
    family: string
    warnings: string[]
    transitions: Transition[]
    incomplete: boolean
    cells: Map<string, Group[]>
}
export interface Comparison {
    columns: Column[]
    warnings: string[]
    fields: Map<string, Field>
    changed: Set<string>
}

export async function comparePins(base: Pins, head: Pins, index: Digests, lookup: Lookup): Promise<Comparison> {
    const fields = new Map<string, Field>()
    const warnings: string[] = []
    const columns: Column[] = []
    const changed = new Set<string>()
    const pending: Promise<void>[] = []
    for (const family of new Set([...base.keys(), ...head.keys()])) {
        const oldPins = base.get(family)
        const newPins = head.get(family)
        const column: Column = { family, warnings: [], transitions: [], incomplete: false, cells: new Map() }
        const unchanged: string[] = []
        const members: Promise<Transition>[] = []

        async function resolve(pin: Pin | undefined, arch: string, side: string) {
            if (!pin) return
            const tags = index[pin.reference] ?? []
            const tag = tags.includes(pin.tag) ? pin.tag :
                [...tags].sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]
            const report = tag && await lookup(pin.reference, tag, arch)
            if (!report) {
                column.incomplete = true
                column.warnings.push(`${arch} ${side} unavailable · ${pin.tag} · ${pin.reference}`)
                return { tag: pin.tag }
            }
            if (tag !== pin.tag) column.warnings.push(`${arch} ${side} resolves to ${tag}, comment says ${pin.tag}`)
            return report
        }

        for (const arch of new Set([...(oldPins?.keys() ?? []), ...(newPins?.keys() ?? [])])) {
            const old = oldPins?.get(arch)
            const next = newPins?.get(arch)
            if (old && next && old.reference === next.reference) {
                unchanged.push(arch)
                if (old.tag !== next.tag) warnings.push(`${family} ${arch} · comment changed from ${old.tag} to ${next.tag} with identical digest`)
                continue
            }
            if (oldPins && newPins && (!old || !next)) column.warnings.push(`${arch} ${old ? 'removed' : 'added'}`)
            if (old && next && old.tag === next.tag) column.warnings.push(`${arch} image changed under the same tag`)
            members.push(Promise.all([resolve(old, arch, 'before'), resolve(next, arch, 'after')])
                .then(([before, after]) => ({ archs: [arch], before, after })))
        }
        if (!members.length) continue
        columns.push(column)
        if (unchanged.length) column.warnings.push('Unchanged pins · ' + unchanged.join(', '))
        pending.push(Promise.all(members).then(rows => buildColumn(column, rows, fields)))
    }
    await Promise.all(pending)
    for (const column of columns) {
        for (const [id, groups] of column.cells) {
            if (groups.some(g => g.before !== g.after)) changed.add(id)
        }
    }
    return { columns, warnings, fields, changed }
}

function buildColumn(column: Column, rows: Transition[], fields: Map<string, Field>) {
    const comparable = []
    const headers = new Map<string, Transition>()
    for (const { archs, before, after } of rows) {
        const key = JSON.stringify([before?.name ?? column.family, before?.tag, after?.name ?? column.family, after?.tag])
        const header = headers.get(key)
        if (header) {
            header.archs.push(...archs)
            if (before?.name) header.before = before
            if (after?.name) header.after = after
        } else headers.set(key, { archs: [...archs], before, after })
        if ((before && !before.fields) || (after && !after.fields)) continue
        const values = (side?: Side) => new Map(side?.fields?.map(field => {
            fields.set(field.id, field)
            column.cells.set(field.id, [])
            return [field.id, field.value] as const
        }))
        comparable.push({ arch: archs[0], old: values(before), next: values(after) })
    }
    column.transitions = [...headers.values()]
    if (new Set(rows.map(r => r.before?.tag + '→' + r.after?.tag)).size > 1) {
        column.warnings.push('Different tag transitions across architectures')
    }
    for (const [id, groups] of column.cells) {
        for (const { arch, old, next } of comparable) {
            const before = old.get(id)
            const after = next.get(id)
            const group = groups.find(g => g.before === before && g.after === after)
            if (group) group.archs.push(arch)
            else groups.push({ archs: [arch], before, after })
        }
    }
}
