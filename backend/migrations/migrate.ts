import { Client } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config();

const client = new Client({
  connectionString: process.env.DATABASE_URL,
});

async function runMigration(file: string, up: boolean) {
  const content = fs.readFileSync(file, 'utf8');
  const direction = up ? '-- UP' : '-- DOWN';
  const match = content.split(direction);
  if (match.length < 2) return;

  const sql = match[1].split('--')[0].trim();
  if (!sql) return;

  await client.query(sql);
}

async function migrate(up: boolean) {
  await client.connect();

  const migrationDir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(migrationDir)
    .filter(f => f.endsWith('.sql'))
    .sort();

  const appliedVersions = new Set<number>();
  try {
    const result = await client.query('SELECT version FROM schema_versions');
    result.rows.forEach(r => appliedVersions.add(r.version));
  } catch (err) {
    if (err.message.includes('relation "schema_versions" does not exist')) {
      await runMigration(path.join(migrationDir, '003_create_schema_versions.sql'), true);
    } else {
      throw err;
    }
  }

  for (const file of files) {
    const version = parseInt(file.split('_')[0], 10);
    const applied = appliedVersions.has(version);
    const shouldRun = up ? !applied : applied;

    if (shouldRun) {
      console.log(`${up ? 'Applying' : 'Rolling back'} migration: ${file}`);
      try {
        await client.query('BEGIN');
        await runMigration(path.join(migrationDir, file), up);
        if (up) {
          await client.query('INSERT INTO schema_versions (version) VALUES ($1)', [version]);
        } else {
          await client.query('DELETE FROM schema_versions WHERE version = $1', [version]);
        }
        await client.query('COMMIT');
        console.log(`✅ ${up ? 'Applied' : 'Rolled back'}: ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        console.error(`❌ Migration failed: ${file}`, err);
        process.exit(1);
      }
    }
  }

  await client.end();
}

// Usage: npm run migrate -- up/down
const direction = process.argv[2];
if (direction === 'up') {
  migrate(true);
} else if (direction === 'down') {
  migrate(false);
} else {
  console.error('Usage: npm run migrate <up|down>');
  process.exit(1);
}