// Only public documentation and explicitly selected informational pages are checked.
import {posix} from 'node:path';
const repos = ['capo689', 'TopGear', 'Cornell', 'Agent-Exchange', 'BookLite', 'VRT2',
  'auscan', 'approval-workflow-example', 'adam-cagle-portfolio', 'renew', 'kelly',
  'Donkey', 'name', 'nani-releases', 'strata-releases'];
const pages = [
  ['https://adamcagle.com/', /AI Engineer/i],
  ['https://adamcagle.com/resume', /résumé|resume/i],
  ['https://adamcagle.com/projects/journey-church', /Journey/i],
  ['https://adamcagle.com/agency689', /Agency689/i],
  ['https://adamcagle.com/skills/finisher', /finisher/i],
  ['https://adamcagle.com/apps', /Nani/i],
  ['https://naniaccounting.com/downloads', /Nani/i],
  ['https://www.renewbend.com/', /renew/i],
  ['https://www.kellymillerrealestate.com/', /Kelly/i],
  ['https://donkey-mauve.vercel.app/', /Donkey/i]
];

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

async function read(url) {
  const headers = url.startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN
    ? {authorization:'Bearer ' + process.env.GITHUB_TOKEN} : {};
  let error;
  for (let i=0; i<2; i++) {
    try {
      const response = await fetch(url, {headers, redirect:'manual', signal:AbortSignal.timeout(15000)});
      if (response.ok) return await response.text();
      if ([401,403,429].includes(response.status) || response.status < 400) {
        console.warn('Inconclusive', response.status, url);
        return;
      }
      error = response.status;
    } catch (e) { error = e.message; }
    if (!i) await new Promise(resolve => setTimeout(resolve, 2000));
  }
  fail(url + ' failed after retry: ' + error);
}

const inventory = new Map();
for (const repo of repos) {
  const tree = await read('https://api.github.com/repos/capo689/' + repo + '/git/trees/main?recursive=1');
  if (!tree) continue;
  const {tree:items,truncated} = JSON.parse(tree);
  if (truncated) { fail('Incomplete tree: ' + repo); continue; }
  inventory.set(repo,new Set(items.map(item => item.path)));
}
for (const [repo, paths] of inventory) {
  const file = [...paths].find(path => /^readme\.md$/i.test(path));
  if (!file) { fail('Missing README: ' + repo); continue; }
  const md = await read('https://raw.githubusercontent.com/capo689/' + repo + '/main/' + file);
  if (!md) continue;
  const ids = new Set([...md.matchAll(/^#+ (.+)$/gm)].map(m =>
    m[1].toLowerCase().trim().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-')));
  for (const [,target] of md.matchAll(/\]\(([^\s)]+)\)/g)) {
    const [path,fragment] = target.split('#');
    const github = path.match(/^https:\/\/github.com\/capo689\/([^/]+)\/(?:blob|tree)\/main\/(.+)$/);
    if (github) {
      if (!inventory.get(github[1])?.has(github[2])) fail(repo + ' → ' + target);
    } else if (!path && fragment && !ids.has(fragment)) fail(repo + ' → ' + target);
    else if (path && !/^[a-z]+:/i.test(path) && !paths.has(posix.normalize(path).replace(/\/$/,''))) {
      fail(repo + ' → ' + target);
    }
  }
  console.log(repo, 'checked', file);
}
for (const [url, expected] of pages) {
  const html = await read(url);
  if (!html) continue;
  const title = html.match(/<title[^>]*>([^<]+)/i)?.[1] ?? '';
  console.log(url, title);
  if (/sign in|access denied|just a moment/i.test(title)) console.warn('Inconclusive:',url);
  else if (/not found|404/i.test(title) || !expected.test(html)) fail('Unexpected page: ' + url);
}
