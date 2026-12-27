import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'

const Ajv = createRequire(import.meta.url)('ajv/dist/2020')
const read = name => JSON.parse(readFileSync(new URL('../../docs/development/continuity/' + name, import.meta.url)))
const spec = read('openapi.json')
const scenario = read('pause-rewind.json')
const ajv = new Ajv({ strict: true })
const root = 'https://flow.invalid/contract'
ajv.addKeyword('components')
const schema = name => ajv.getSchema(root + '#/components/schemas/' + name)
ajv.addSchema({ components: spec.components }, root)

test('wire examples match the session and progress schemas', () => {
  assert.equal(scenario.contract, spec.info.version)
  const validate = (type, data) => {
    const check = schema(type)
    assert.equal(check(data), true, ajv.errorsText(check.errors))
  }
  for (const example of spec.components.schemas.Capabilities.examples) validate('Capabilities', example)
  validate('File', scenario.file)
  for (const step of scenario.steps) {
    validate('Event', step.request)
    validate(step.response.status === 'stale' ? 'Conflict' : 'Result', step.response)
  }
})

test('files are one-based and clients cannot assert authority or send unconfirmed events', () => {
  const valid = scenario.steps[0].request
  assert.equal(schema('File')({ ...scenario.file, index: 0 }), false)
  for (const extra of [
    { sequence: 0 }, { position_ms: 1.5 }, { duration_ms: -1 }, { expected_revision: 2 ** 53 },
    { event: 'buffering' }, { event: 'seek_failed' }, { event: 'requested' },
    { profile: 'other' }, { source: 'manual' }, { watched: true }, { hash: scenario.file.hash },
  ]) assert.equal(schema('Event')({ ...valid, ...extra }), false)
})

test('the preview contract has distinct operations and references resolved schemas', () => {
  const ids = new Set()
  for (const [path, operations] of Object.entries(spec.paths)) {
    for (const op of Object.values(operations)) {
      assert.equal(ids.has(op.operationId), false)
      ids.add(op.operationId)
      assert.equal(op['x-stage'], path === '/capabilities' ? 'existing' : 'preview')
      for (const msg of [op.requestBody, ...Object.values(op.responses)]) {
        if (msg?.content) assert.ok(ajv.getSchema(root + msg.content['application/json'].schema.$ref))
      }
    }
  }
})
