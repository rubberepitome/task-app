/**
 * Generates version.json using Netlify env vars (COMMIT_REF, BRANCH) or local git info.
 * Zero external dependencies — runs cleanly on Netlify and locally.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function runGit(cmd) {
  try {
    return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

const fullSha = (process.env.COMMIT_REF || runGit('git rev-parse HEAD') || '').trim();
const shortSha = fullSha ? fullSha.slice(0, 7) : 'local';
const branch = (process.env.BRANCH || runGit('git rev-parse --abbrev-ref HEAD') || 'main').trim();

// Prefer exact tag on HEAD, otherwise latest reachable tag, otherwise v0.1.1 fallback
const exactTag = runGit('git describe --tags --exact-match HEAD');
const latestTag = exactTag || runGit('git describe --tags --abbrev=0') || 'v0.1.1';

const versionInfo = {
  tag: latestTag,
  sha: shortSha,
  fullSha,
  branch,
  builtAt: new Date().toISOString()
};

const outPath = path.join(__dirname, '..', 'version.json');
fs.writeFileSync(outPath, JSON.stringify(versionInfo, null, 2) + '\n', 'utf8');
console.log(`Generated version.json: ${versionInfo.tag} (${versionInfo.sha}) on ${versionInfo.branch}`);
