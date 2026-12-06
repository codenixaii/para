import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const errors = [];

function walk(dir, ext) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

// 1. Syntax check all JS files
const jsFiles = [
  ...walk(path.join(root, 'api'), '.js'),
  ...walk(path.join(root, 'lib'), '.js'),
  ...walk(path.join(root, 'public', 'js'), '.js')
];

for (const file of jsFiles) {
  try {
    execSync(`node --check "${file}"`, { stdio: 'pipe' });
  } catch (err) {
    errors.push(`Syntax error in ${file}: ${err.stderr?.toString() || err.message}`);
  }
}

// 2. Security check: no server secrets in public/
const publicFiles = [
  ...walk(path.join(root, 'public'), '.js'),
  ...walk(path.join(root, 'public'), '.html')
];
const forbidden = ['NVIDIA_API', 'COMPOSIO_API', 'SUPABASE_SERVICE_ROLE_KEY', 'nvapi-'];
for (const file of publicFiles) {
  const content = fs.readFileSync(file, 'utf8');
  for (const secret of forbidden) {
    if (content.includes(secret)) {
      errors.push(`Security violation: "${secret}" found in frontend file ${file}`);
    }
  }
}

// 3. Required HTML pages
const requiredPages = [
  'index.html',
  'auth.html',
  'auth-callback.html',
  'chat.html',
  'integrations.html',
  'projects.html',
  'tasks.html',
  'library.html',
  'settings.html',
  'profile.html'
];
for (const page of requiredPages) {
  if (!fs.existsSync(path.join(root, 'public', page))) {
    errors.push(`Missing required page: public/${page}`);
  }
}

// 4. Required SQL migrations with RLS
const requiredTables = [
  'para_profiles.sql',
  'para_conversations.sql',
  'para_messages.sql',
  'para_memory.sql',
  'para_integrations.sql',
  'para_tasks.sql',
  'para_projects.sql',
  'para_usage.sql',
  'para_generated_content.sql',
  'para_agent_runs.sql'
];
for (const sql of requiredTables) {
  const full = path.join(root, 'database', sql);
  if (!fs.existsSync(full)) {
    errors.push(`Missing SQL migration: database/${sql}`);
  } else {
    const content = fs.readFileSync(full, 'utf8');
    if (!content.includes('ENABLE ROW LEVEL SECURITY')) {
      errors.push(`RLS missing in database/${sql}`);
    }
  }
}

if (errors.length > 0) {
  console.error('VERIFICATION FAILED:\n' + errors.join('\n'));
  process.exit(1);
}

console.log(`VERIFICATION PASSED: ${jsFiles.length} JS modules syntax-checked, ${requiredPages.length} HTML pages, ${requiredTables.length} RLS SQL migrations, 0 frontend secret leaks.`);
