import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const git = (args, cwd = rootDir) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const run = () => {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html is missing. Run `pnpm build` first.');
  }

  const remoteUrl = git(['remote', 'get-url', 'origin']);
  const userName = git(['config', 'user.name']) || 'GitHub Pages Deploy';
  const userEmail = git(['config', 'user.email']) || 'deploy@users.noreply.github.com';
  const sourceSha = git(['rev-parse', '--short', 'HEAD']);

  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'modern-strips-pages-'));
  try {
    fs.cpSync(distDir, stageDir, { recursive: true });
    git(['init', '-b', 'gh-pages'], stageDir);
    git(['config', 'user.name', userName], stageDir);
    git(['config', 'user.email', userEmail], stageDir);
    git(['add', '-A'], stageDir);
    git(['commit', '-m', `Deploy GitHub Pages from ${sourceSha}`], stageDir);
    execFileSync('git', ['push', '--force', remoteUrl, 'HEAD:refs/heads/gh-pages'], {
      cwd: stageDir,
      stdio: 'inherit',
    });
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
};

run();
