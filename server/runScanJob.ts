import 'dotenv/config';
import { getServiceConfigStatus, runFormalScanJob } from './formalScan.ts';

async function main() {
  const status = getServiceConfigStatus();
  if (!status.geminiConfigured || !status.firestoreConfigured) {
    console.error(
      JSON.stringify({
        ok: false,
        error: `正式掃描環境尚未齊備：${status.missingRequirements.join('、')}`,
      })
    );
    process.exitCode = 1;
    return;
  }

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
