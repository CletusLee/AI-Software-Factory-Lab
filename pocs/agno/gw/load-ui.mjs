import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import ts from 'typescript'
import { readFileSync } from 'node:fs'

// Resolve Next.js @/ imports and preserve circular modules as CommonJS does.
const cache = new Map()
const require = createRequire(import.meta.url)
export function load(file) {
  if (cache.has(file)) return cache.get(file)
  const exports = {}
  cache.set(file, exports)
  const result = ts.transpileModule(readFileSync(file + '.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  Function(
    'exports',
    'require',
    result.outputText
  )(exports, (spec) => {
    if (spec.startsWith('@/')) return load(resolve('/ui/src', spec.slice(2)))
    if (spec.startsWith('.')) return load(resolve(dirname(file), spec))
    return require(spec)
  })
  return exports
}
