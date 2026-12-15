import 'dotenv/config';
import { runFormalScanJob } from './formalScan.ts';

async function main() {
  try {
    const result = await runFormalScanJob();
    console.log(JSON.stringify({ ok: true, result }, null, 2));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ ok: false, error: message }));
    process.exitCode = 1;
  }
}

main();
