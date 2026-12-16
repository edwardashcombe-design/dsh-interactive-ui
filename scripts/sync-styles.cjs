// Embeds lib/styles.css into lib/client.js between the CSS markers.
// Run after editing styles.css:  node scripts/sync-styles.cjs
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const cssPath = path.join(root, 'lib', 'styles.css');
const clientPath = path.join(root, 'lib', 'client.js');
const css = fs.readFileSync(cssPath, 'utf8');
let client = fs.readFileSync(clientPath, 'utf8');
const re = /\/\*__IUI_CSS_START__\*\/[\s\S]*?\/\*__IUI_CSS_END__\*\//;
if (!re.test(client)) throw new Error('CSS markers not found in lib/client.js');
client = client.replace(re, '/*__IUI_CSS_START__*/' + JSON.stringify(css) + '/*__IUI_CSS_END__*/');
fs.writeFileSync(clientPath, client);
console.log('embedded ' + css.length + ' css chars; client.js is now ' + client.length + ' chars');
