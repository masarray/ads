import fs from 'node:fs';
const html=fs.readFileSync(new URL('../public/showroom/index.html',import.meta.url),'utf8');
const engine=fs.readFileSync(new URL('../public/showroom/station-engine.js',import.meta.url),'utf8');
new Function(engine+'\n'+html.split('<script>')[1].split('</script>')[0]);
await import('./test-station-engine.mjs');

await import('./test-soe-journal.mjs');

await import('./test-bay-measurements.mjs');

await import('./test-showroom-wall.mjs');
