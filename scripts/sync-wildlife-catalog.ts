import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SPECIES_DATABASE, WILDLIFE_STORIES } from '../src/data/wildlifeCatalog';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const seeder = spawn(
  process.env.PYTHON ?? 'python',
  ['-m', 'backend.seed_mongodb'],
  {
    cwd: projectRoot,
    stdio: ['pipe', 'inherit', 'inherit'],
  }
);

seeder.on('error', (error) => {
  console.error(`Could not start the Python catalog seeder: ${error.message}`);
  process.exitCode = 1;
});

seeder.stdin.on('error', (error) => {
  console.error(`Could not send catalog data to the Python seeder: ${error.message}`);
  process.exitCode = 1;
});

seeder.on('close', (code, signal) => {
  if (signal) {
    console.error(`The Python catalog seeder stopped by signal ${signal}.`);
    process.exitCode = 1;
    return;
  }
  process.exitCode = code ?? 1;
});

seeder.stdin.end(
  JSON.stringify({
    species: SPECIES_DATABASE,
    stories: WILDLIFE_STORIES,
  })
);
