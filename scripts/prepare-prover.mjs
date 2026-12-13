import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

const frontend = fileURLToPath(new URL('../', import.meta.url))
const ceremony = resolve(frontend, '../contracts/ceremony/v1')
const artifacts = process.env.CONFLUXIA_PROVER_DIR
  ? resolve(process.env.CONFLUXIA_PROVER_DIR)
  : join(ceremony, 'artifacts/confluxia-groth16-v1')
const output = join(frontend, 'public/prover')
const checksums = new Map((await readFile(join(ceremony, 'SHA256SUMS'), 'utf8')).trim().split(/\r?\n/)
  .map((line) => line.trim().split(/\s+/).reverse()))

await mkdir(output, { recursive: true })
for (const file of ['withdraw.json', 'withdraw_proving_key.bin', 'UPSTREAM-LICENSE']) {
  const source = join(artifacts, file)
  const content = await readFile(source).catch((error) => {
    if (error.code !== 'ENOENT') throw error
    throw new Error(`Missing ${file}. Extract the Confluxia v1 ceremony bundle into ${artifacts} or set CONFLUXIA_PROVER_DIR.`)
  })
  const hash = createHash('sha256').update(content).digest('hex')
  if (hash !== checksums.get(file)) throw new Error(`SHA-256 mismatch for ${file}`)
  await writeFile(join(output, file), content)
}

const bundle = await rolldown({
  input: join(frontend, 'scripts/proof-worker.cjs'),
  platform: 'browser',
  transform: { define: { window: 'globalThis', 'navigator.hardwareConcurrency': '2' } },
  external: ['worker_threads', 'crypto'],
  resolve: { alias: { assert: 'assert/' } },
})
try {
  await bundle.write({ file: join(output, 'proof-worker.js'), format: 'iife', codeSplitting: false })
} finally {
  await bundle.close()
}
