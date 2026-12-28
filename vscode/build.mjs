// Builds engine/ into webview/ and copies in what the package shares with the desktop app.
import { execSync } from 'node:child_process';
import { cpSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const run = (cmd) => execSync(cmd, { cwd: at('../engine'), stdio: 'inherit' });
if (!existsSync(at('../engine/node_modules'))) run('npm ci');
run('npm run build -- --outDir ../vscode/webview');
cpSync(at('../engine/src/i18n'), at('webview/i18n'), { recursive: true });
for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.txt']) cpSync(at(`../${f}`), at(f));
