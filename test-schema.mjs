// 只检查注册阶段，不打开数据库，也不依赖开发机是否装了宿主包。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const home = mkdtempSync(join(tmpdir(), 'neuron-schema-'))
process.on('exit', () => rmSync(home, { recursive: true, force: true }))
process.env.DSH_HOME = home
mkdirSync(join(home, 'neuron-memory'))
writeFileSync(join(home, 'neuron-memory', 'config.json'), JSON.stringify({ advanced: true, autoSync: false }))

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@deepseek-ai/dsh-tools') throw new Error('Host tools unavailable')
    if (specifier === './lib/neuron.mjs') {
      return { shortCircuit: true, url: 'data:text/javascript,export class NeuronStore { constructor() { throw Error("unexpected database access") } }' }
    }
    return nextResolve(specifier, context)
  },
})
const { apply } = await import('./index.js')
hooks.deregister()

const schemas = new Map()
apply({
  tools: { register(tool) { schemas.set(tool.name, tool.parameters) } },
  effect() {},
})
assert.equal(schemas.size, 12)
const required = { neuron_recall: ['query'], neuron_learn: ['text'] }
for (const [name, schema] of schemas) {
  assert.equal(schema.type, 'object', name)
  assert.deepEqual(schema.required, required[name], name)
  for (const field of Object.values(schema.properties)) {
    assert.ok(!Object.hasOwn(field, 'required'), name)
  }
}
assert.deepEqual(schemas.get('neuron_stats').properties, {})
assert.deepEqual(schemas.get('neuron_recall').properties.mode.enum, ['lite', 'full'])
assert.equal(schemas.get('neuron_learn').properties.text.type, 'string')
assert.equal(schemas.get('neuron_opening').properties.includeWork.type, 'boolean')
