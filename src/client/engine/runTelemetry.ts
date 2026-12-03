// ============================================================================
// RUN TELEMETRY (client side): the recorder itself lives in
// `src/shared/telemetry/runTelemetry.ts` so the headless sim bot writes the
// same CSV. This file keeps the browser-only download helper.
// ============================================================================

export {
  RunTelemetry,
  TELEMETRY_SAMPLE_SEC,
  telemetrySourceName,
  type TelemetryMeta,
  type TelemetrySnapshot,
  type TelemetryWorld,
} from '@shared/telemetry/runTelemetry';

/** Triggers a browser download of the given CSV text. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1000);
}
