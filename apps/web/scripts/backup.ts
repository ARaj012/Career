/**
 * Encrypted backup of every table in the database's public schema.
 * Supabase's free plan keeps no backups, so this runs weekly in GitHub Actions and
 * keeps the file there for 30 days. The repository is public, so the file is
 * encrypted (AES-256-GCM) with BACKUP_PASSPHRASE; without it, nothing is written.
 *
 *   npx tsx scripts/backup.ts                       # writes backups/snova-backup-<date>.json.gz.enc
 *   npx tsx scripts/backup.ts --decrypt=<file>      # turns a backup back into readable .json
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BACKUP_PASSPHRASE
 * Not included: sign-in accounts (auth.users), which Supabase Auth keeps; students
 * can sign in again with Google and their data is matched by user id.
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { basename, join } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const MAGIC = Buffer.from('SNOVABK1')

function key(passphrase: string, salt: Buffer) {
  return scryptSync(passphrase, salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
}

export function encrypt(plain: Buffer, passphrase: string): Buffer {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(passphrase, salt), iv)
  const body = Buffer.concat([cipher.update(plain), cipher.final()])
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body])
}

export function decrypt(file: Buffer, passphrase: string): Buffer {
  if (!file.subarray(0, 8).equals(MAGIC)) throw new Error('Not a Snova backup file')
  const salt = file.subarray(8, 24), iv = file.subarray(24, 36), tag = file.subarray(36, 52)
  const decipher = createDecipheriv('aes-256-gcm', key(passphrase, salt), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(file.subarray(52)), decipher.final()])
}

function arg(name: string) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.split('=').slice(1).join('=') : undefined
}

async function main() {
  const passphrase = process.env.BACKUP_PASSPHRASE ?? ''
  if (passphrase.length < 12) {
    console.error('❌ BACKUP_PASSPHRASE is missing or shorter than 12 characters. Add it as a GitHub secret (and keep a copy somewhere safe).')
    process.exit(1)
  }

  const toDecrypt = arg('decrypt')
  if (toDecrypt) {
    const json = gunzipSync(decrypt(readFileSync(toDecrypt), passphrase))
    const out = toDecrypt.replace(/\.json\.gz\.enc$/, '') + '.json'
    writeFileSync(out, json)
    console.log(`✅ Decrypted to ${out}`)
    return
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '')
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    console.error('❌ NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required')
    process.exit(1)
  }
  const db = createClient(url, serviceKey, { auth: { persistSession: false } })

  // Every table and view the API can see (from its OpenAPI description)
  const spec = await fetch(`${url}/rest/v1/`, { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }).then((r) => r.json())
  const tables = Object.keys(spec?.definitions ?? {}).sort()
  if (!tables.length) throw new Error('Could not list the tables')

  const dump: Record<string, unknown[]> = {}
  let rows = 0
  const failed: string[] = []
  for (const table of tables) {
    const all: unknown[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from(table).select('*').range(from, from + 999)
      if (error) { failed.push(`${table}: ${error.message}`); break }
      all.push(...(data ?? []))
      if (!data || data.length < 1000) break
    }
    dump[table] = all
    rows += all.length
  }

  const date = new Date().toISOString().slice(0, 10)
  const payload = { created_at: new Date().toISOString(), tables: dump }
  const file = encrypt(gzipSync(Buffer.from(JSON.stringify(payload))), passphrase)
  mkdirSync('backups', { recursive: true })
  const out = join('backups', `snova-backup-${date}.json.gz.enc`)
  writeFileSync(out, file)
  console.log(`✅ Backed up ${tables.length} tables, ${rows} rows → ${basename(out)} (${(file.length / 1024 / 1024).toFixed(1)} MB, encrypted)`)
  if (failed.length) {
    console.log(`⚠️ Could not read ${failed.length} table(s):\n  ${failed.join('\n  ')}`)
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error('❌ Backup failed:', err)
  process.exit(1)
})
