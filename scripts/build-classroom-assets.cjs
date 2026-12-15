// Build-time CSS bundling. Source files remain authoritative; no JS or private data is bundled.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const sources = ["css/student-learning-health.css","student-input.css","writing-gallery.css"];
const htmlPath = path.join(root, 'student.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const links = sources.map(source => {
  const escaped = source.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&');
  const matches = html.match(new RegExp('<link\\s+rel="stylesheet"\\s+href="' + escaped + '(?:\\?[^"]*)?"\\s*/?>', 'g'));
  if (!matches || matches.length !== 1) throw new Error('Expected one stylesheet link: ' + source);
  return matches[0];
});
const css = sources.map(source => {
  const content = fs.readFileSync(path.join(root, source), 'utf8');
  if (/@import\b|url\s*\(/i.test(content)) throw new Error('Relative or imported CSS requires review: ' + source);
  return '/* ' + source + ' */\n' + content + '\n';
}).join('\n');
const hash = crypto.createHash('sha256').update(css).digest('hex').slice(0, 20);
const filename = 'student-extras.' + hash + '.css';
const dir = path.join(root, 'assets', 'classroom-bundles');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, filename), css);
const block = links.map(link => html.indexOf(link));
if (!(block[0] < block[1] && block[1] < block[2])) throw new Error('Unexpected stylesheet order');
if (html.slice(block[0] + links[0].length, block[1]).trim() || html.slice(block[1] + links[1].length, block[2]).trim()) throw new Error('Stylesheets are no longer adjacent');
html = html.replace(links[0], '<link rel="stylesheet" href="assets/classroom-bundles/' + filename + '">');
for (const link of links.slice(1)) html = html.replace(link, '');
fs.writeFileSync(htmlPath, html);
console.log('Classroom CSS bundle: 3 requests -> 1 (' + filename + ', ' + Buffer.byteLength(css) + ' bytes)');
