// usage: node count-nodes.mjs issue.json
import { readFileSync } from 'node:fs';

const issue = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const doc = issue.fields ? issue.fields.description : issue.description;
const types = {};
let textChars = 0;

const walk = (n) => {
  if (!n) return;
  types[n.type] = (types[n.type] || 0) + 1;
  for (const m of n.marks || []) {
    if (m.type === 'link') types['(link mark)'] = (types['(link mark)'] || 0) + 1;
  }
  if (n.type === 'text' && typeof n.text === 'string') textChars += n.text.length;
  (n.content || []).forEach(walk);
};

if (doc) walk(doc);

console.log(
  JSON.stringify(
    {
      types: Object.fromEntries(Object.entries(types).sort()),
      textChars,
      attachments: (issue.fields && issue.fields.attachment ? issue.fields.attachment : []).length,
      labels: issue.fields ? issue.fields.labels : [],
      priority: issue.fields && issue.fields.priority ? issue.fields.priority.name : null,
      summary: issue.fields ? issue.fields.summary : null,
    },
    null,
    2,
  ),
);
