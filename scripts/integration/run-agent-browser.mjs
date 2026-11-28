#!/usr/bin/env node
// Ephemeral integration runner.
//
//   1. starts a disposable PostgreSQL via testcontainers (pgvector image, same as `mercato test:ephemeral`)
//   2. initializes (migrations + seed), builds and starts the app against it
//   3. runs every `.ai/qa/tests/agent-browser/TC-*.sh` scenario with the agent-browser CLI
//   4. always tears the app and the container down
//
// Why not `yarn mercato test:ephemeral`? Its readiness probe calls /api/customers/people,
// and the `customers` module is not enabled in this app, so it never becomes ready.
//
// Env:
//   AGENT_BROWSER_BIN              agent-browser executable (default: `agent-browser` on PATH)
//   INTEGRATION_DATABASE_URL       skip testcontainers and use this database (local runs without Docker only)
//   INTEGRATION_POSTGRES_IMAGE     override the Postgres image
//   INTEGRATION_SKIP_BUILD=1       reuse an existing `.next` build
//   INTEGRATION_APP_READY_TIMEOUT_SECONDS  default 180
//   INTEGRATION_SCENARIO           run only scenarios whose file name contains this text
import { spawn, spawnSync } from 'node:child_process'
import { readdirSync, mkdirSync, existsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const scenarioDir = path.join(root, '.ai', 'qa', 'tests', 'agent-browser')
const artifactDir = path.join(root, '.ai', 'qa', 'test-results', 'agent-browser')

const POSTGRES_IMAGE = process.env.INTEGRATION_POSTGRES_IMAGE || 'pgvector/pgvector:pg16'
const INIT_SQL = `CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
\\connect template1
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
`
const ADMIN_EMAIL = 'admin@acme.com'
const ADMIN_PASSWORD = 'secret'
const readyTimeoutMs = Number(process.env.INTEGRATION_APP_READY_TIMEOUT_SECONDS || 180) * 1000

const log = (message) => console.log(`[integration] ${message}`)

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

function runYarn(args, env, label) {
  log(`${label}...`)
  const result = spawnSync('yarn', args, { cwd: root, env, stdio: 'inherit' })
  if (result.status !== 0) throw new Error(`${label} failed (exit ${result.status ?? result.signal})`)
}

async function waitForApp(baseUrl, child) {
  const deadline = Date.now() + readyTimeoutMs
  let lastError = 'no response yet'
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`App process exited early with code ${child.exitCode}`)
    try {
      const response = await fetch(`${baseUrl}/login`, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })
      if (response.status === 200) {
        const form = new URLSearchParams({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
        const login = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
          signal: AbortSignal.timeout(10_000),
        })
        if (login.ok) return
        lastError = `POST /api/auth/login returned ${login.status}`
      } else {
        lastError = `GET /login returned ${response.status}`
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  throw new Error(`App not ready within ${readyTimeoutMs / 1000}s (${lastError})`)
}

async function startDatabase() {
  if (process.env.INTEGRATION_DATABASE_URL) {
    log('Using INTEGRATION_DATABASE_URL (testcontainers skipped).')
    return { url: process.env.INTEGRATION_DATABASE_URL, stop: async () => {} }
  }
  const { GenericContainer } = await import('testcontainers')
  log(`Starting PostgreSQL container (${POSTGRES_IMAGE})...`)
  const container = await new GenericContainer(POSTGRES_IMAGE)
    .withEnvironment({ POSTGRES_DB: 'mercato_test', POSTGRES_USER: 'mercato', POSTGRES_PASSWORD: 'secret' })
    .withCopyContentToContainer([{ content: INIT_SQL, target: '/docker-entrypoint-initdb.d/00-extensions.sql' }])
    .withExposedPorts(5432)
    .start()
  const url = `postgres://mercato:secret@${container.getHost()}:${container.getMappedPort(5432)}/mercato_test`
  return { url, stop: () => container.stop().catch((error) => log(`Container stop failed: ${error.message}`)) }
}

function runScenarios(baseUrl) {
  const filter = process.env.INTEGRATION_SCENARIO
  const files = readdirSync(scenarioDir)
    .filter((name) => /^TC-.*\.sh$/.test(name) && (!filter || name.includes(filter)))
    .sort()
  if (files.length === 0) throw new Error(`No scenarios found in ${scenarioDir}`)
  mkdirSync(artifactDir, { recursive: true })
  const failures = []
  for (const file of files) {
    log(`Scenario ${file}`)
    const result = spawnSync('sh', [path.join(scenarioDir, file)], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        BASE_URL: baseUrl,
        ADMIN_EMAIL,
        ADMIN_PASSWORD,
        ARTIFACT_DIR: artifactDir,
        BROWSER_SESSION: `it-${file.replace(/\W+/g, '-')}-${process.pid}`,
        AGENT_BROWSER_BIN: process.env.AGENT_BROWSER_BIN || 'agent-browser',
      },
    })
    if (result.status !== 0) failures.push(file)
  }
  log(`${files.length - failures.length}/${files.length} scenarios passed.`)
  return failures
}

async function main() {
  const database = await startDatabase()
  let app = null
  try {
    const port = await freePort()
    const baseUrl = `http://127.0.0.1:${port}`
    const env = {
      ...process.env,
      NODE_ENV: 'production',
      DATABASE_URL: database.url,
      BASE_URL: baseUrl,
      APP_URL: baseUrl,
      NEXT_PUBLIC_APP_URL: baseUrl,
      PORT: String(port),
      JWT_SECRET: 'om-ephemeral-integration-jwt-secret',
      TENANT_DATA_ENCRYPTION_FALLBACK_KEY: 'om-ephemeral-integration-fallback-key',
      OM_INIT_ADMIN_PASSWORD: ADMIN_PASSWORD,
      OM_INIT_EMPLOYEE_PASSWORD: ADMIN_PASSWORD,
      OM_INTEGRATION_TEST: 'true',
      OM_TEST_MODE: '1',
      OM_TEST_AUTH_RATE_LIMIT_MODE: 'opt-in',
      OM_DISABLE_EMAIL_DELIVERY: '1',
      AUTO_SPAWN_SCHEDULER: 'false',
      DEMO_MODE: 'false',
      CACHE_STRATEGY: 'memory',
      OM_CLI_QUIET: '1',
      MERCATO_QUIET: '1',
      NEXT_TELEMETRY_DISABLED: '1',
    }
    runYarn(['initialize'], env, 'Initializing database (migrations + seed)')
    if (process.env.INTEGRATION_SKIP_BUILD === '1' && existsSync(path.join(root, '.next'))) {
      log('INTEGRATION_SKIP_BUILD=1: reusing existing build.')
    } else {
      runYarn(['build'], env, 'Building application')
    }
    log(`Starting application on ${baseUrl}`)
    app = spawn('yarn', ['start'], { cwd: root, env, stdio: 'inherit', detached: true })
    await waitForApp(baseUrl, app)
    log('Application is ready.')
    const failures = runScenarios(baseUrl)
    if (failures.length > 0) {
      console.error(`[integration] FAILED: ${failures.join(', ')}`)
      process.exitCode = 1
    }
  } catch (error) {
    console.error(`[integration] ERROR: ${error instanceof Error ? error.message : error}`)
    process.exitCode = 1
  } finally {
    if (app && app.exitCode === null) {
      try {
        process.kill(-app.pid, 'SIGTERM')
      } catch {
        app.kill('SIGTERM')
      }
    }
    await database.stop()
  }
}

await main()
