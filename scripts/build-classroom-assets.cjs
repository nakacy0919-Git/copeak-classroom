// Build-time stylesheet bundling, preserving cascade and document placement.
// Never bundle authenticated API responses or private data.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const groups = [
  { page: 'student.html', name: 'student-extras', sources: [
    'css/student-learning-health.css', 'student-input.css', 'writing-gallery.css'
  ] },
  { page: 'teacher.html', name: 'teacher-head', sources: [
    'deadline-notice.css', 'css/self-introduction-builder.css',
    'teacher-assignment-cards.css', 'teacher-learning-notice-settings.css',
    'teacher-thumbnail.css', 'writing-gallery.css', 'css/vocadash-dashboard.css'
  ] },
  { page: 'teacher.html', name: 'teacher-tail', sources: [
    'writing-theater-library.css', 'css/vocadash-wizard.css'
  ] }
];
const escapeRegex = value => value.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
function buildGroup(group, base = root) {
  const htmlPath = path.join(base, group.page);
  let html = fs.readFileSync(htmlPath, 'utf8');
  const links = group.sources.map(source => {
    const pattern = new RegExp('<link\\s+rel="stylesheet"\\s+href="' +
      escapeRegex(source) + '(?:\\?[^"]*)?"\\s*/?>', 'g');
    const matches = html.match(pattern);
    if (!matches || matches.length !== 1) throw new Error('Expected one stylesheet: ' + source);
    return matches[0];
  });
  for (let i = 1; i < links.length; i++) {
    const prev = html.indexOf(links[i-1]) + links[i-1].length;
    const next = html.indexOf(links[i]);
    if (next < prev || html.slice(prev, next).trim()) throw new Error('Nonadjacent styles: ' + group.name);
  }
  const css = group.sources.map(source => {
    const content = fs.readFileSync(path.join(base, source), 'utf8');
    if (/@(?:import|charset|namespace)\b|url\s*\(/i.test(content)) {
      throw new Error('CSS with import/URL/namespace requires review: ' + source);
    }
    return '/* ' + source + ' */\n' + content + '\n';
  }).join('\n');
  const hash = crypto.createHash('sha256').update(css).digest('hex').slice(0,20);
  const filename = group.name + '.' + hash + '.css';
  const dir = path.join(base, 'assets', 'classroom-bundles');
  fs.mkdirSync(dir, {recursive:true});
  fs.writeFileSync(path.join(dir, filename), css);
  html = html.replace(links[0], '<link rel="stylesheet" href="assets/classroom-bundles/' + filename + '">');
  for (const link of links.slice(1)) html = html.replace(link, '');
  fs.writeFileSync(htmlPath, html);
  console.log('Classroom CSS bundle: ' + group.name + ' ' + links.length + ' requests -> 1 (' + filename + ', ' + Buffer.byteLength(css) + ' bytes)');
  return { filename, css, links };
}
if (require.main === module) groups.forEach(group => buildGroup(group));
module.exports = {groups, buildGroup};
