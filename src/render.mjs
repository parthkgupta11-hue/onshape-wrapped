import fs from 'node:fs';

export function render(stats) {
  const html = fs.readFileSync(new URL('./template.html', import.meta.url), 'utf8');
  // "<" is escaped so a document name can never close the script tag.
  const json = JSON.stringify(stats).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return html.replace('__DATA__', () => json);
}
