import { writeFile } from 'node:fs/promises';
import { fetchWeather } from './weather.mjs';

const target = process.argv[2];
if (!target) throw new Error('Output path required');
const data = await fetchWeather();
await writeFile(target, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log('Fetched:', data.fetched, 'METAR:', Object.keys(data.metar).length,
  'TAF:', Object.keys(data.taf).length);
