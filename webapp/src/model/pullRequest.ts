import Version from './Version'
import { parseRepoName } from './nameParsing'
import { comparePins, parsePins, type Digests } from './comparison'
import { compareStandardNames } from './standards'

const repo = 'pypa/cibuildwheel'
export const prUrl = (number: string) => `https://github.com/${repo}/pull/${number}`

export function prNumber(input: string, allowNumber = false) {
    const text = input.trim()
    return text.match(/^https?:\/\/github\.com\/pypa\/cibuildwheel\/pull\/([1-9]\d*)(?:[/?#].*)?$/i)?.[1]
        ?? (allowNumber ? text.match(/^#?([1-9]\d*)$/)?.[1] : undefined)
}

async function request(url: string, signal?: AbortSignal) {
    const response = await fetch(url, { signal, cache: 'no-cache' })
    if (!response.ok) throw new Error(`${url} · HTTP ${response.status} · ${await response.text()}`)
    return response
}

let digests: Digests | undefined
export async function loadPR(number: string, signal: AbortSignal) {
    const api = `https://api.github.com/repos/${repo}`
    const pr = await (await request(`${api}/pulls/${number}`, signal)).json()
    const head: string = pr.head.sha
    const comparison = await (await request(`${api}/compare/${pr.base.sha}...${head}?per_page=1`, signal)).json()
    const base: string = comparison.merge_base_commit.sha

    async function pins(sha: string) {
        const url = `https://raw.githubusercontent.com/${repo}/${sha}/cibuildwheel/resources/pinned_docker_images.cfg`
        return parsePins(await (await request(url, signal)).text(), sha)
    }
    const [oldPins, newPins] = await Promise.all([pins(base), pins(head)])
    digests ??= await (await request(new URL('../data/digests.json', import.meta.url).href, signal)).json() as Digests
    const versions = new Map<string, Promise<Version>>()
    const result = await comparePins(oldPins, newPins, digests, async (reference, tag, arch) => {
        const [repository, digest] = reference.split('@')
        const parts = parseRepoName(repository)
        if (parts.arch !== arch) return
        const { domain, org, name } = parts
        const key = `${domain}/${org}/${name}:${tag}`
        if (!versions.has(key)) versions.set(key, Version.get(domain, org, name, tag, signal))
        const report = (await versions.get(key))?.reports[arch]
        if (report?.metadata.manifest_digest !== digest || report.metadata.image !== repository + ':' + tag) return
        return { name, tag, fields: report.fields }
    })
    result.columns.sort((a, b) => compareStandardNames(a.family, b.family))
    return { number, title: String(pr.title), base, head, ...result }
}
